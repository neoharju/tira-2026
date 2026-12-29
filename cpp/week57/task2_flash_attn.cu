// Task 2: FlashAttention forward pass in raw PTX (mma.sync.aligned.m16n8k8 + ldmatrix +
// in-register online softmax using ex2.approx.ftz.f32, causal tile skipping, zero O(N^2) HBM).
// Supports head_dim = 64, seq_len multiple of 64. Each CTA (4 warps = 128 threads) computes
// Br = 64 query rows against streamed Bc = 32 KV tiles.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kBr = 64;
constexpr int kBc = 32;
constexpr int kD = 64;
constexpr float kLog2E = 1.4426950408889634074f;

// XOR swizzle across 8 chunks of 8 halves (128 bytes/row) -> 0 shared-memory bank conflicts.
__device__ __forceinline__ int swz64_col(int row, int chunk) {
    return (chunk ^ (row & 7)) * 8;
}

__global__ void flash_attn_ptx_kernel(int seq_len, bool causal,
                                      span<const half> q, span<const half> k, span<const half> v,
                                      span<float> o) {
    __shared__ alignas(16) half q_sh[kBr][kD];
    __shared__ alignas(16) half kv_sh[2][kBc][kD];  // [0] = K tile, [1] = V tile

    const int tid = static_cast<int>(threadIdx.x);  // 128 threads = 4 warps
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bh = static_cast<int>(blockIdx.y);
    const int q_tile_row = static_cast<int>(blockIdx.x) * kBr;
    const std::size_t bh_off = static_cast<std::size_t>(bh) * seq_len * kD;
    const float scale_log2e = kLog2E * 0.125f;  // log2(e) / sqrt(64)

    // Load Q tile (64 x 64 halves = 512 uint4s -> 4 per thread) once into shared memory, then into registers.
#pragma unroll
    for (int i = 0; i < 4; ++i) {
        const int idx = tid + i * 128;
        const int r = idx >> 3;
        const int ch = idx & 7;
        *reinterpret_cast<uint4*>(&q_sh[r][swz64_col(r, ch)]) =
            *reinterpret_cast<const uint4*>(&q[bh_off + (q_tile_row + r) * kD + ch * 8]);
    }
    __syncthreads();

    // Keep warp's 16x64 Q tile permanently in registers (16 uint32 regs/lane).
    std::uint32_t q_frag[8][2];
    const int warp_q_row = warp * 16;
#pragma unroll
    for (int ks = 0; ks < 8; ++ks) {
        const int r = warp_q_row + (lane & 15);
        ptx::ldmatrix_x2(q_frag[ks], &q_sh[r][swz64_col(r, ks)]);
    }

    float o_acc[8][4] = {};
    float m0 = -1e20f, m1 = -1e20f;
    float l0 = 0.0f, l1 = 0.0f;

    const int r0 = q_tile_row + warp_q_row + (lane >> 2);
    const int r1 = r0 + 8;
    const int num_kv_tiles = causal ? min(seq_len / kBc, (q_tile_row + kBr) / kBc) : (seq_len / kBc);

    for (int kv_t = 0; kv_t < num_kv_tiles; ++kv_t) {
        const int kv_start = kv_t * kBc;

        // Cooperative load of K (32x64) and V (32x64): 256 uint4s each -> 2 per thread.
#pragma unroll
        for (int i = 0; i < 2; ++i) {
            const int idx = tid + i * 128;
            const int r = idx >> 3;
            const int ch = idx & 7;
            *reinterpret_cast<uint4*>(&kv_sh[0][r][swz64_col(r, ch)]) =
                *reinterpret_cast<const uint4*>(&k[bh_off + (kv_start + r) * kD + ch * 8]);
            *reinterpret_cast<uint4*>(&kv_sh[1][r][swz64_col(r, ch)]) =
                *reinterpret_cast<const uint4*>(&v[bh_off + (kv_start + r) * kD + ch * 8]);
        }
        __syncthreads();

        // 1. S = Q * K^T (16x64 * 64x32 = 16x32 in 4 x m16n8k8 accumulators).
        float s_acc[4][4] = {};
#pragma unroll
        for (int ks = 0; ks < 8; ++ks) {
            std::uint32_t k_frag[4];
            ptx::ldmatrix_x4(k_frag, &kv_sh[0][lane][swz64_col(lane, ks)]);
#pragma unroll
            for (int q_idx = 0; q_idx < 4; ++q_idx) {
                ptx::mma_16x8x8_f16(s_acc[q_idx], q_frag[ks], k_frag[q_idx]);
            }
        }

        // 2. Scale by log2(e)/sqrt(d), apply causal mask ONLY on diagonal boundary tiles, compute row max.
        const bool need_mask = causal && (kv_start + kBc - 1 > q_tile_row);
        float mt0 = -1e20f, mt1 = -1e20f;
        if (need_mask) {
#pragma unroll
            for (int q_idx = 0; q_idx < 4; ++q_idx) {
                const int c0 = kv_start + q_idx * 8 + (lane & 3) * 2;
                const int c1 = c0 + 1;
                s_acc[q_idx][0] = (c0 > r0) ? -1e20f : (s_acc[q_idx][0] * scale_log2e);
                s_acc[q_idx][1] = (c1 > r0) ? -1e20f : (s_acc[q_idx][1] * scale_log2e);
                s_acc[q_idx][2] = (c0 > r1) ? -1e20f : (s_acc[q_idx][2] * scale_log2e);
                s_acc[q_idx][3] = (c1 > r1) ? -1e20f : (s_acc[q_idx][3] * scale_log2e);
                mt0 = fmaxf(mt0, fmaxf(s_acc[q_idx][0], s_acc[q_idx][1]));
                mt1 = fmaxf(mt1, fmaxf(s_acc[q_idx][2], s_acc[q_idx][3]));
            }
        } else {
#pragma unroll
            for (int q_idx = 0; q_idx < 4; ++q_idx) {
                s_acc[q_idx][0] *= scale_log2e;
                s_acc[q_idx][1] *= scale_log2e;
                s_acc[q_idx][2] *= scale_log2e;
                s_acc[q_idx][3] *= scale_log2e;
                mt0 = fmaxf(mt0, fmaxf(s_acc[q_idx][0], s_acc[q_idx][1]));
                mt1 = fmaxf(mt1, fmaxf(s_acc[q_idx][2], s_acc[q_idx][3]));
            }
        }
        mt0 = fmaxf(mt0, __shfl_xor_sync(0xffffffffu, mt0, 1));
        mt0 = fmaxf(mt0, __shfl_xor_sync(0xffffffffu, mt0, 2));
        mt1 = fmaxf(mt1, __shfl_xor_sync(0xffffffffu, mt1, 1));
        mt1 = fmaxf(mt1, __shfl_xor_sync(0xffffffffu, mt1, 2));

        // 3. Online softmax update using PTX ex2.approx.ftz.f32.
        const bool valid0 = (mt0 > -1e19f);
        const bool valid1 = (mt1 > -1e19f);
        const float m_new0 = valid0 ? fmaxf(m0, mt0) : m0;
        const float m_new1 = valid1 ? fmaxf(m1, mt1) : m1;
        const float alpha0 = (m0 > -1e19f && valid0) ? ptx::ex2_approx(m0 - m_new0) : 1.0f;
        const float alpha1 = (m1 > -1e19f && valid1) ? ptx::ex2_approx(m1 - m_new1) : 1.0f;

        l0 *= alpha0;
        l1 *= alpha1;
#pragma unroll
        for (int j = 0; j < 8; ++j) {
            o_acc[j][0] *= alpha0;
            o_acc[j][1] *= alpha0;
            o_acc[j][2] *= alpha1;
            o_acc[j][3] *= alpha1;
        }

        float lt0 = 0.0f, lt1 = 0.0f;
        std::uint32_t p_frag[4][2];
#pragma unroll
        for (int q_idx = 0; q_idx < 4; ++q_idx) {
            const float p0 = (s_acc[q_idx][0] > -1e19f) ? ptx::ex2_approx(s_acc[q_idx][0] - m_new0) : 0.0f;
            const float p1 = (s_acc[q_idx][1] > -1e19f) ? ptx::ex2_approx(s_acc[q_idx][1] - m_new0) : 0.0f;
            const float p2 = (s_acc[q_idx][2] > -1e19f) ? ptx::ex2_approx(s_acc[q_idx][2] - m_new1) : 0.0f;
            const float p3 = (s_acc[q_idx][3] > -1e19f) ? ptx::ex2_approx(s_acc[q_idx][3] - m_new1) : 0.0f;
            lt0 += p0 + p1;
            lt1 += p2 + p3;
            p_frag[q_idx][0] = ptx::pack_f16x2(p0, p1);
            p_frag[q_idx][1] = ptx::pack_f16x2(p2, p3);
        }
        lt0 += __shfl_xor_sync(0xffffffffu, lt0, 1);
        lt0 += __shfl_xor_sync(0xffffffffu, lt0, 2);
        lt1 += __shfl_xor_sync(0xffffffffu, lt1, 1);
        lt1 += __shfl_xor_sync(0xffffffffu, lt1, 2);
        l0 += lt0;
        l1 += lt1;
        m0 = m_new0;
        m1 = m_new1;

        // 4. O += P * V (16x32 * 32x64 = 16x64) with zero shared-memory round-trip for P!
#pragma unroll
        for (int q_idx = 0; q_idx < 4; ++q_idx) {
            std::uint32_t v_lo[4], v_hi[4];
            const int v_row = q_idx * 8 + (lane & 7);
            const int c_lo = lane >> 3;
            const int c_hi = 4 + (lane >> 3);
            ptx::ldmatrix_x4_trans(v_lo, &kv_sh[1][v_row][swz64_col(v_row, c_lo)]);
            ptx::ldmatrix_x4_trans(v_hi, &kv_sh[1][v_row][swz64_col(v_row, c_hi)]);
#pragma unroll
            for (int j = 0; j < 4; ++j) {
                ptx::mma_16x8x8_f16(o_acc[j], p_frag[q_idx], v_lo[j]);
                ptx::mma_16x8x8_f16(o_acc[4 + j], p_frag[q_idx], v_hi[j]);
            }
        }
        __syncthreads();
    }

    const float inv_l0 = 1.0f / l0;
    const float inv_l1 = 1.0f / l1;
#pragma unroll
    for (int j = 0; j < 8; ++j) {
        const int col = j * 8 + (lane & 3) * 2;
        *reinterpret_cast<float2*>(&o[bh_off + r0 * kD + col]) = {o_acc[j][0] * inv_l0, o_acc[j][1] * inv_l0};
        *reinterpret_cast<float2*>(&o[bh_off + r1 * kD + col]) = {o_acc[j][2] * inv_l1, o_acc[j][3] * inv_l1};
    }
}

}  // namespace

void flash_attn_fwd(cuda::stream_ref stream, int bh, int seq_len, int head_dim, bool causal,
                    span<const half> q, span<const half> k, span<const half> v, span<float> o) {
    (void)head_dim;
    const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(seq_len / kBr, bh)));
    cuda::launch(stream, cfg, flash_attn_ptx_kernel, seq_len, causal, q, k, v, o);
}

}  // namespace w57
