// Task 7: SASS stall surgery — eliminating stall_long_scoreboard, stall_mio_throttle, and
// barrier stalls on attention decode (head_dim = 128) via:
//   (1) 128-bit vectorized ld.global.nc.v4.f32 (LDG.E.128: 4x fewer load instructions & MIO ops)
//   (2) 2-stage register prefetching (issuing K[t+4] & V[t+4] before reducing K[t] & V[t])
//   (3) 4-warp split-sequence parallelism per head (128 threads/CTA -> 4x MLP per SM, ZERO
//       __syncthreads() in the entire K/V loop, and ONE final LSE merge in shared memory!).
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kHeadDim = 128;
constexpr int kWarps = 4;
constexpr int kThreads = kWarps * 32;  // 128 threads/head -> 4x memory-level parallelism per SM
constexpr float kLog2E = 1.4426950408889634074f;

// 4 warps (128 threads) per head; each warp strides across tokens (t = warp, warp+4, ...)
// while each lane owns 4 contiguous floats (float4) of head_dim = 128.
__global__ void decode_attn_stall_free_kernel(int num_heads, int seq_len,
                                              span<const float> q, span<const float> k,
                                              span<const float> v, span<float> out) {
    const int h = static_cast<int>(blockIdx.x);
    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    if (h >= num_heads || seq_len <= 0) return;

    const float scale_log2e = kLog2E * rsqrtf(static_cast<float>(kHeadDim));
    const float* q_h = &q[static_cast<std::size_t>(h) * kHeadDim];
    const float* k_h = &k[static_cast<std::size_t>(h) * seq_len * kHeadDim];
    const float* v_h = &v[static_cast<std::size_t>(h) * seq_len * kHeadDim];

    // Hold entire query vector across the 32 warp lanes (1 float4 per lane = 128 floats).
    const float4 qv = ptx::ldg_nc_v4(q_h + lane * 4);

    float m_run = -1e20f;
    float l_run = 0.0f;
    float4 o_acc{0.0f, 0.0f, 0.0f, 0.0f};

    if (warp < seq_len) {
        const std::size_t first_off = static_cast<std::size_t>(warp) * kHeadDim + lane * 4;
        float4 kv_cur = ptx::ldg_nc_v4(k_h + first_off);
        float4 vv_cur = ptx::ldg_nc_v4(v_h + first_off);

        for (int t = warp; t < seq_len; t += kWarps) {
            float4 kv_nxt{};
            float4 vv_nxt{};
            if (t + kWarps < seq_len) {
                const std::size_t nxt_off = static_cast<std::size_t>(t + kWarps) * kHeadDim + lane * 4;
                kv_nxt = ptx::ldg_nc_v4(k_h + nxt_off);
                vv_nxt = ptx::ldg_nc_v4(v_h + nxt_off);
            }

            float dot = fmaf(qv.x, kv_cur.x, fmaf(qv.y, kv_cur.y, fmaf(qv.z, kv_cur.z, qv.w * kv_cur.w)));
#pragma unroll
            for (int off = 16; off > 0; off >>= 1) {
                dot += __shfl_xor_sync(0xffffffffu, dot, off);
            }

            const float score = dot * scale_log2e;
            const float m_new = fmaxf(m_run, score);
            const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
            const float p = ptx::ex2_approx(score - m_new);

            o_acc.x = fmaf(p, vv_cur.x, o_acc.x * alpha);
            o_acc.y = fmaf(p, vv_cur.y, o_acc.y * alpha);
            o_acc.z = fmaf(p, vv_cur.z, o_acc.z * alpha);
            o_acc.w = fmaf(p, vv_cur.w, o_acc.w * alpha);
            l_run = l_run * alpha + p;
            m_run = m_new;

            kv_cur = kv_nxt;
            vv_cur = vv_nxt;
        }
    }

    // Single end-of-sequence LSE merge across the 4 warps in shared memory.
    __shared__ alignas(16) float4 warp_o[kWarps][32];
    __shared__ float warp_m[kWarps];
    __shared__ float warp_l[kWarps];

    warp_o[warp][lane] = o_acc;
    if (lane == 0) {
        warp_m[warp] = m_run;
        warp_l[warp] = l_run;
    }
    __syncthreads();

    if (warp == 0) {
        const float m_max = fmaxf(fmaxf(warp_m[0], warp_m[1]), fmaxf(warp_m[2], warp_m[3]));
        float l_tot = 0.0f;
        float4 o_tot{0.0f, 0.0f, 0.0f, 0.0f};
#pragma unroll
        for (int w = 0; w < kWarps; ++w) {
            if (warp_l[w] > 0.0f) {
                const float sc = ptx::ex2_approx(warp_m[w] - m_max);
                const float4 wo = warp_o[w][lane];
                o_tot.x = fmaf(sc, wo.x, o_tot.x);
                o_tot.y = fmaf(sc, wo.y, o_tot.y);
                o_tot.z = fmaf(sc, wo.z, o_tot.z);
                o_tot.w = fmaf(sc, wo.w, o_tot.w);
                l_tot = fmaf(sc, warp_l[w], l_tot);
            }
        }
        const float inv_l = 1.0f / l_tot;
        *reinterpret_cast<float4*>(&out[static_cast<std::size_t>(h) * kHeadDim + lane * 4]) =
            float4{o_tot.x * inv_l, o_tot.y * inv_l, o_tot.z * inv_l, o_tot.w * inv_l};
    }
}

}  // namespace

void decode_attn_stall_free(cuda::stream_ref stream, int num_heads, int seq_len, int head_dim,
                            span<const float> q, span<const float> k, span<const float> v, span<float> out) {
    (void)head_dim;
    const auto cfg = cuda::make_config(cuda::block_dims<kThreads>(), cuda::grid_dims(num_heads));
    cuda::launch(stream, cfg, decode_attn_stall_free_kernel, num_heads, seq_len, q, k, v, out);
}

}  // namespace w57
