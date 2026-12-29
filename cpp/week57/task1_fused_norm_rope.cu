// Task 1: Fused Residual Add + RMSNorm + Interleaved RoPE + Symmetric INT8 KV-Cache Quantizer.
// Reads x, residual, gamma, cos, sin in ONE vectorized HBM pass (ld.global.nc.v4.f32), keeps
// per-thread chunks in registers (up to d = 2048 across 128 threads = 4 float4s/thread), and
// emits residual_out, q_out, kv_int8, and kv_scales with zero intermediate HBM traffic.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kThreads = 128;  // 4 warps -> up to 4 * 4 * 128 = 2048 floats in registers
constexpr int kMaxVecsPerThread = 4;

__global__ void fused_norm_rope_kv_kernel(int rows, int d, float eps,
                                          span<const float> x, span<const float> residual,
                                          span<const float> gamma, span<const float> cos_table,
                                          span<const float> sin_table, span<float> residual_out,
                                          span<float> q_out, span<std::int8_t> kv_int8,
                                          span<float> kv_scales) {
    const int row = static_cast<int>(blockIdx.x);
    if (row >= rows) return;
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;
    const int vec_d = d >> 2;  // number of float4 chunks per row
    const int half_d = d >> 1;

    const float* x_row = &x[static_cast<std::size_t>(row) * d];
    const float* r_row = &residual[static_cast<std::size_t>(row) * d];
    const float* cos_row = &cos_table[static_cast<std::size_t>(row) * half_d];
    const float* sin_row = &sin_table[static_cast<std::size_t>(row) * half_d];
    float* r_out_row = &residual_out[static_cast<std::size_t>(row) * d];
    float* q_out_row = &q_out[static_cast<std::size_t>(row) * d];
    std::int8_t* kv_row = &kv_int8[static_cast<std::size_t>(row) * d];

    float4 reg_res[kMaxVecsPerThread];
    float4 reg_gam[kMaxVecsPerThread];
    float sum_sq = 0.0f;

    // Single vectorized HBM read pass: x + residual -> reg_res, write residual_out, accumulate sum_sq.
#pragma unroll
    for (int i = 0; i < kMaxVecsPerThread; ++i) {
        const int v = tid + i * kThreads;
        if (v < vec_d) {
            const float4 xv = ptx::ldg_nc_v4(x_row + v * 4);
            const float4 rv = ptx::ldg_nc_v4(r_row + v * 4);
            const float4 gv = ptx::ldg_nc_v4(gamma.data() + v * 4);
            float4 s{xv.x + rv.x, xv.y + rv.y, xv.z + rv.z, xv.w + rv.w};
            reg_res[i] = s;
            reg_gam[i] = gv;
            *reinterpret_cast<float4*>(r_out_row + v * 4) = s;
            sum_sq = fmaf(s.x, s.x, sum_sq);
            sum_sq = fmaf(s.y, s.y, sum_sq);
            sum_sq = fmaf(s.z, s.z, sum_sq);
            sum_sq = fmaf(s.w, s.w, sum_sq);
        }
    }

    // Warp + block reduction for RMS.
#pragma unroll
    for (int off = 16; off > 0; off >>= 1) {
        sum_sq += __shfl_xor_sync(0xffffffffu, sum_sq, off);
    }
    __shared__ float shared_red[4];
    __shared__ float shared_max[4];
    if (lane == 0) shared_red[warp] = sum_sq;
    __syncthreads();
    if (tid == 0) {
        const float tot = shared_red[0] + shared_red[1] + shared_red[2] + shared_red[3];
        shared_red[0] = ptx::rsqrt_nr(tot / static_cast<float>(d) + eps);
    }
    __syncthreads();
    const float inv_rms = shared_red[0];

    // Apply RMSNorm + interleaved RoPE directly in registers and compute row absmax.
    float4 reg_q[kMaxVecsPerThread];
    float local_max = 0.0f;
#pragma unroll
    for (int i = 0; i < kMaxVecsPerThread; ++i) {
        const int v = tid + i * kThreads;
        if (v < vec_d) {
            const float y0 = reg_res[i].x * inv_rms * reg_gam[i].x;
            const float y1 = reg_res[i].y * inv_rms * reg_gam[i].y;
            const float y2 = reg_res[i].z * inv_rms * reg_gam[i].z;
            const float y3 = reg_res[i].w * inv_rms * reg_gam[i].w;
            const float2 cs0 = *reinterpret_cast<const float2*>(cos_row + v * 2);
            const float2 sn0 = *reinterpret_cast<const float2*>(sin_row + v * 2);
            float4 qv;
            qv.x = fmaf(y0, cs0.x, -y1 * sn0.x);
            qv.y = fmaf(y0, sn0.x, y1 * cs0.x);
            qv.z = fmaf(y2, cs0.y, -y3 * sn0.y);
            qv.w = fmaf(y2, sn0.y, y3 * cs0.y);
            reg_q[i] = qv;
            *reinterpret_cast<float4*>(q_out_row + v * 4) = qv;
            local_max = fmaxf(local_max, fmaxf(fmaxf(fabsf(qv.x), fabsf(qv.y)), fmaxf(fabsf(qv.z), fabsf(qv.w))));
        }
    }

#pragma unroll
    for (int off = 16; off > 0; off >>= 1) {
        local_max = fmaxf(local_max, __shfl_xor_sync(0xffffffffu, local_max, off));
    }
    if (lane == 0) shared_max[warp] = local_max;
    __syncthreads();
    if (tid == 0) {
        const float amax = fmaxf(fmaxf(shared_max[0], shared_max[1]), fmaxf(shared_max[2], shared_max[3]));
        const float sc = amax > 0.0f ? (amax / 127.0f) : 1.0f;
        shared_max[0] = sc;
        kv_scales[row] = sc;
    }
    __syncthreads();
    const float inv_scale = 1.0f / shared_max[0];

    // Pack 4 INT8 values into one 32-bit coalesced store per chunk.
#pragma unroll
    for (int i = 0; i < kMaxVecsPerThread; ++i) {
        const int v = tid + i * kThreads;
        if (v < vec_d) {
            const auto qbyte = [&](float val) -> std::uint8_t {
                const int qi = __float2int_rn(fminf(fmaxf(val * inv_scale, -127.0f), 127.0f));
                return static_cast<std::uint8_t>(static_cast<std::int8_t>(qi));
            };
            const std::uint32_t packed = static_cast<std::uint32_t>(qbyte(reg_q[i].x)) |
                                         (static_cast<std::uint32_t>(qbyte(reg_q[i].y)) << 8) |
                                         (static_cast<std::uint32_t>(qbyte(reg_q[i].z)) << 16) |
                                         (static_cast<std::uint32_t>(qbyte(reg_q[i].w)) << 24);
            *reinterpret_cast<std::uint32_t*>(kv_row + v * 4) = packed;
        }
    }
}

}  // namespace

void fused_norm_rope_kv(cuda::stream_ref stream, int rows, int d, float eps,
                        span<const float> x, span<const float> residual, span<const float> gamma,
                        span<const float> cos_table, span<const float> sin_table,
                        span<float> residual_out, span<float> q_out,
                        span<std::int8_t> kv_int8, span<float> kv_scales) {
    const auto cfg = cuda::make_config(cuda::block_dims<kThreads>(), cuda::grid_dims(rows));
    cuda::launch(stream, cfg, fused_norm_rope_kv_kernel, rows, d, eps,
                 x, residual, gamma, cos_table, sin_table, residual_out, q_out, kv_int8, kv_scales);
}

}  // namespace w57
