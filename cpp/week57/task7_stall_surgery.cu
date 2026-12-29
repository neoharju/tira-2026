// Task 7: SASS stall surgery — eliminating stall_long_scoreboard and stall_mio_throttle
// on attention decode (head_dim = 128) via:
//   (1) 128-bit vectorized ld.global.nc.v4.f32 (LDG.E.128: 4x fewer load instructions & MIO ops)
//   (2) 2-stage register prefetching (issuing K[t+1] & V[t+1] before reducing K[t] & V[t])
//   (3) Warp-only 32-thread ownership (each lane owns 4 dims of head_dim = 128 -> ZERO shared
//       memory traffic and ZERO __syncthreads() in the entire K/V loop!).
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kHeadDim = 128;
constexpr float kLog2E = 1.4426950408889634074f;

// 1 warp (32 lanes) per head; each lane holds 4 contiguous floats (float4) of Q and O.
__global__ void decode_attn_stall_free_kernel(int num_heads, int seq_len,
                                              span<const float> q, span<const float> k,
                                              span<const float> v, span<float> out) {
    const int h = static_cast<int>(blockIdx.x);
    const int lane = static_cast<int>(threadIdx.x);  // 0..31
    if (h >= num_heads || seq_len <= 0) return;

    const float scale_log2e = kLog2E * rsqrtf(static_cast<float>(kHeadDim));
    const float* q_h = &q[static_cast<std::size_t>(h) * kHeadDim];
    const float* k_h = &k[static_cast<std::size_t>(h) * seq_len * kHeadDim];
    const float* v_h = &v[static_cast<std::size_t>(h) * seq_len * kHeadDim];

    // Hold entire query vector across the 32 warp lanes (1 float4 per lane = 128 floats).
    const float4 qv = ptx::ldg_nc_v4(q_h + lane * 4);

    // Prologue prefetch of token 0 (K and V) to kick off DRAM pipeline immediately.
    float4 kv_cur = ptx::ldg_nc_v4(k_h + lane * 4);
    float4 vv_cur = ptx::ldg_nc_v4(v_h + lane * 4);

    float m_run = -1e20f;
    float l_run = 0.0f;
    float4 o_acc{0.0f, 0.0f, 0.0f, 0.0f};

    for (int t = 0; t < seq_len; ++t) {
        // Issue next token's 128-bit loads BEFORE consuming current token to hide LDG latency!
        float4 kv_nxt{};
        float4 vv_nxt{};
        if (t + 1 < seq_len) {
            const std::size_t nxt_off = static_cast<std::size_t>(t + 1) * kHeadDim + lane * 4;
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

    const float inv_l = 1.0f / l_run;
    float4 o_final{o_acc.x * inv_l, o_acc.y * inv_l, o_acc.z * inv_l, o_acc.w * inv_l};
    *reinterpret_cast<float4*>(&out[static_cast<std::size_t>(h) * kHeadDim + lane * 4]) = o_final;
}

}  // namespace

void decode_attn_stall_free(cuda::stream_ref stream, int num_heads, int seq_len, int head_dim,
                            span<const float> q, span<const float> k, span<const float> v, span<float> out) {
    (void)head_dim;
    const auto cfg = cuda::make_config(cuda::block_dims<32>(), cuda::grid_dims(num_heads));
    cuda::launch(stream, cfg, decode_attn_stall_free_kernel, num_heads, seq_len, q, k, v, out);
}

}  // namespace w57
