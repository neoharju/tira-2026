// Task 4: FlashMLA paged latent KV-cache decode (block_size = 64, Split-KV across SMs,
// absorbed latent projection q_h . [c_t^{KV}; k_t^R] -> weighted sum of c_t^{KV}, LSE combine).
// 4 warps per Split-KV CTA process disjoint tokens within each 64-token page using 128-bit
// ld.global.nc.v4.f32 loads and warp-only reductions (ZERO __syncthreads() in the token loop!),
// merging the 4 warps once per split via exact log-sum-exp before Stage 2 cross-split combine.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kPageSize = 64;
constexpr float kLog2E = 1.4426950408889634074f;
constexpr int kThreads = 128;  // 4 warps per Split-KV CTA
constexpr int kWarps = kThreads >> 5;

// Stage 1: Each CTA computes one KV split for one (batch, head) pair.
// Grid: (num_splits, batch * num_heads). Block: 128 threads (4 warps).
// Each warp owns a strided subset of tokens in the split with ZERO per-token CTA barriers!
__global__ void flash_mla_split_kernel(MlaConfig cfg, span<const float> q, span<const float> kv_cache,
                                       span<const int> block_table, span<const int> seq_lens,
                                       span<float> partial_o, span<float> partial_lse) {
    const int split = static_cast<int>(blockIdx.x);
    const int bh = static_cast<int>(blockIdx.y);
    const int b = bh / cfg.num_heads;
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;

    const int d_lat = cfg.d_latent;  // multiple of 32, <= 128
    const int d_tot = d_lat + cfg.d_rope;
    const int seq = seq_lens[b];
    const int total_pages = (seq + kPageSize - 1) / kPageSize;
    const int pages_per_split = (total_pages + cfg.num_splits - 1) / cfg.num_splits;
    const int p_begin = split * pages_per_split;
    const int p_end = min(p_begin + pages_per_split, total_pages);

    const std::size_t out_slot = static_cast<std::size_t>(bh) * cfg.num_splits + split;
    if (p_begin >= p_end) {
        if (tid == 0) partial_lse[out_slot] = -1e20f;
        for (int d = tid; d < d_lat; d += kThreads) partial_o[out_slot * d_lat + d] = 0.0f;
        return;
    }

    __shared__ alignas(16) float q_sh[256];
    __shared__ float warp_o[kWarps][128];
    __shared__ float warp_m[kWarps];
    __shared__ float warp_l[kWarps];

    const float* q_ptr = &q[static_cast<std::size_t>(bh) * d_tot];
    for (int d = tid; d < d_tot; d += kThreads) q_sh[d] = q_ptr[d];
    __syncthreads();

    const float scale_log2e = kLog2E * rsqrtf(static_cast<float>(d_tot));
    const int d_tot_v4 = d_tot >> 2;
    const int elems_per_lane = d_lat >> 5;  // 1..4

    float m_run = -1e20f;
    float l_run = 0.0f;
    float o_acc[4] = {};

    for (int pg = p_begin; pg < p_end; ++pg) {
        const int phys_blk = block_table[b * cfg.max_blocks + pg];
        const int t_start = pg * kPageSize;
        const int t_end = min(t_start + kPageSize, seq);
        const int valid_in_page = t_end - t_start;
        const float* page_ptr = &kv_cache[static_cast<std::size_t>(phys_blk) * kPageSize * d_tot];

        for (int off = warp; off < valid_in_page; off += kWarps) {
            const float* kv_ptr = page_ptr + static_cast<std::size_t>(off) * d_tot;

            // 128-bit vectorized warp-only Q . [c_t^{KV}; k_t^R] dot product (zero __syncthreads!).
            float dot = 0.0f;
            for (int v4 = lane; v4 < d_tot_v4; v4 += 32) {
                const float4 qv = *reinterpret_cast<const float4*>(&q_sh[v4 * 4]);
                const float4 kv = ptx::ldg_nc_v4(kv_ptr + v4 * 4);
                dot = fmaf(qv.x, kv.x, fmaf(qv.y, kv.y, fmaf(qv.z, kv.z, fmaf(qv.w, kv.w, dot))));
            }
#pragma unroll
            for (int sh = 16; sh > 0; sh >>= 1) {
                dot += __shfl_xor_sync(0xffffffffu, dot, sh);
            }

            const float score = dot * scale_log2e;
            const float m_new = fmaxf(m_run, score);
            const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
            const float w = ptx::ex2_approx(score - m_new);

            // Absorbed MLA: V_t is the first d_latent components of the same cached latent vector!
            if (elems_per_lane == 2) {
                const float2 vv = *reinterpret_cast<const float2*>(kv_ptr + lane * 2);
                o_acc[0] = fmaf(w, vv.x, o_acc[0] * alpha);
                o_acc[1] = fmaf(w, vv.y, o_acc[1] * alpha);
            } else if (elems_per_lane == 4) {
                const float4 vv = ptx::ldg_nc_v4(kv_ptr + lane * 4);
                o_acc[0] = fmaf(w, vv.x, o_acc[0] * alpha);
                o_acc[1] = fmaf(w, vv.y, o_acc[1] * alpha);
                o_acc[2] = fmaf(w, vv.z, o_acc[2] * alpha);
                o_acc[3] = fmaf(w, vv.w, o_acc[3] * alpha);
            } else {
                for (int e = 0; e < elems_per_lane; ++e) {
                    o_acc[e] = fmaf(w, kv_ptr[lane * elems_per_lane + e], o_acc[e] * alpha);
                }
            }
            l_run = l_run * alpha + w;
            m_run = m_new;
        }
    }

    // Single end-of-split LSE merge across the 4 warps in shared memory.
    for (int e = 0; e < elems_per_lane; ++e) {
        warp_o[warp][lane * elems_per_lane + e] = o_acc[e];
    }
    if (lane == 0) {
        warp_m[warp] = m_run;
        warp_l[warp] = l_run;
    }
    __syncthreads();

    if (tid < d_lat) {
        const float m_max = fmaxf(fmaxf(warp_m[0], warp_m[1]), fmaxf(warp_m[2], warp_m[3]));
        float l_tot = 0.0f;
        float o_tot = 0.0f;
#pragma unroll
        for (int w = 0; w < kWarps; ++w) {
            if (warp_l[w] > 0.0f) {
                const float sc = ptx::ex2_approx(warp_m[w] - m_max);
                o_tot = fmaf(sc, warp_o[w][tid], o_tot);
                l_tot = fmaf(sc, warp_l[w], l_tot);
            }
        }
        partial_o[out_slot * d_lat + tid] = (l_tot > 0.0f) ? (o_tot / l_tot) : 0.0f;
        if (tid == 0) {
            partial_lse[out_slot] = (l_tot > 0.0f) ? ((m_max + log2f(l_tot)) / kLog2E) : -1e20f;
        }
    }
}

// Stage 2: Log-sum-exp combine across all num_splits partitions per (batch, head).
__global__ void flash_mla_combine_kernel(MlaConfig cfg, span<const float> partial_o,
                                         span<const float> partial_lse, span<float> out) {
    const int bh = static_cast<int>(blockIdx.x);
    const int d = static_cast<int>(threadIdx.x);
    if (d >= cfg.d_latent) return;

    const std::size_t base = static_cast<std::size_t>(bh) * cfg.num_splits;
    float m_max = -1e20f;
    for (int s = 0; s < cfg.num_splits; ++s) {
        m_max = fmaxf(m_max, partial_lse[base + s]);
    }
    float w_sum = 0.0f;
    float acc = 0.0f;
    for (int s = 0; s < cfg.num_splits; ++s) {
        const float lse = partial_lse[base + s];
        if (lse > -1e19f) {
            const float w = ptx::ex2_approx((lse - m_max) * kLog2E);
            acc = fmaf(w, partial_o[(base + s) * cfg.d_latent + d], acc);
            w_sum += w;
        }
    }
    out[static_cast<std::size_t>(bh) * cfg.d_latent + d] = (w_sum > 0.0f) ? (acc / w_sum) : 0.0f;
}

}  // namespace

void flash_mla_decode(cuda::stream_ref stream, MlaConfig cfg,
                      span<const float> q, span<const float> kv_cache,
                      span<const int> block_table, span<const int> seq_lens,
                      span<float> partial_o, span<float> partial_lse, span<float> out) {
    const int total_bh = cfg.batch * cfg.num_heads;
    const auto split_cfg = cuda::make_config(
        cuda::block_dims<kThreads>(), cuda::grid_dims(dim3(cfg.num_splits, total_bh)));
    cuda::launch(stream, split_cfg, flash_mla_split_kernel, cfg, q, kv_cache, block_table, seq_lens,
                 partial_o, partial_lse);

    const auto comb_cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(total_bh));
    cuda::launch(stream, comb_cfg, flash_mla_combine_kernel, cfg, span<const float>(partial_o),
                 span<const float>(partial_lse), out);
}

}  // namespace w57
