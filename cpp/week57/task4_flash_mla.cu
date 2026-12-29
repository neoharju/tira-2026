// Task 4: FlashMLA paged latent KV-cache decode (block_size = 64, Split-KV across SMs,
// absorbed latent projection q_h . [c_t^{KV}; k_t^R] -> weighted sum of c_t^{KV}, LSE combine).
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kPageSize = 64;
constexpr float kLog2E = 1.4426950408889634074f;
constexpr int kThreads = 128;  // 4 warps per Split-KV CTA

// Stage 1: Each CTA computes one KV split for one (batch, head) pair.
// Grid: (num_splits, batch * num_heads). Block: 128 threads (4 warps).
// Threads partition d_latent (up to 128) for O accumulation, while warps collaborate on Q.K dot.
__global__ void flash_mla_split_kernel(MlaConfig cfg, span<const float> q, span<const float> kv_cache,
                                       span<const int> block_table, span<const int> seq_lens,
                                       span<float> partial_o, span<float> partial_lse) {
    const int split = static_cast<int>(blockIdx.x);
    const int bh = static_cast<int>(blockIdx.y);
    const int b = bh / cfg.num_heads;
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;

    const int d_lat = cfg.d_latent;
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

    // Cache query vector [d_tot] in shared memory for fast broadcast across all threads.
    __shared__ float q_sh[256];
    __shared__ float warp_dots[4];
    __shared__ float s_score;
    const float* q_ptr = &q[static_cast<std::size_t>(bh) * d_tot];
    for (int d = tid; d < d_tot; d += kThreads) q_sh[d] = q_ptr[d];
    __syncthreads();

    const float scale_log2e = kLog2E * rsqrtf(static_cast<float>(d_tot));
    float m_run = -1e20f;
    float l_run = 0.0f;
    float o_val = 0.0f;  // each thread with tid < d_lat owns one output channel (d_lat <= 128)

    for (int pg = p_begin; pg < p_end; ++pg) {
        const int phys_blk = block_table[b * cfg.max_blocks + pg];
        const int t_start = pg * kPageSize;
        const int t_end = min(t_start + kPageSize, seq);
        const int valid_in_page = t_end - t_start;
        const float* page_ptr = &kv_cache[static_cast<std::size_t>(phys_blk) * kPageSize * d_tot];

        for (int off = 0; off < valid_in_page; ++off) {
            const float* kv_ptr = page_ptr + static_cast<std::size_t>(off) * d_tot;

            // Cooperative Q . [c_t^{KV}; k_t^R] dot product across all 128 threads.
            float partial_dot = 0.0f;
            for (int d = tid; d < d_tot; d += kThreads) {
                partial_dot = fmaf(q_sh[d], kv_ptr[d], partial_dot);
            }
#pragma unroll
            for (int sh = 16; sh > 0; sh >>= 1) {
                partial_dot += __shfl_xor_sync(0xffffffffu, partial_dot, sh);
            }
            if (lane == 0) warp_dots[warp] = partial_dot;
            __syncthreads();
            if (tid == 0) {
                s_score = (warp_dots[0] + warp_dots[1] + warp_dots[2] + warp_dots[3]) * scale_log2e;
            }
            __syncthreads();

            const float score = s_score;
            const float m_new = fmaxf(m_run, score);
            const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
            const float w = ptx::ex2_approx(score - m_new);
            if (tid < d_lat) {
                // Absorbed MLA: value vector V_t IS the first d_latent components of the same latent vector!
                o_val = fmaf(w, kv_ptr[tid], o_val * alpha);
            }
            l_run = l_run * alpha + w;
            m_run = m_new;
        }
    }

    if (tid < d_lat) {
        partial_o[out_slot * d_lat + tid] = (l_run > 0.0f) ? (o_val / l_run) : 0.0f;
    }
    if (tid == 0) {
        // Store natural-log LSE = (m_run + log2(l_run)) / log2(e) for numerically exact combine.
        partial_lse[out_slot] = (l_run > 0.0f) ? ((m_run + log2f(l_run)) / kLog2E) : -1e20f;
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
    const auto split_cfg = cuda::make_config(cuda::block_dims<kThreads>(), cuda::grid_dims(dim3(cfg.num_splits, total_bh)));
    cuda::launch(stream, split_cfg, flash_mla_split_kernel, cfg, q, kv_cache, block_table, seq_lens,
                 partial_o, partial_lse);

    const auto comb_cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(total_bh));
    cuda::launch(stream, comb_cfg, flash_mla_combine_kernel, cfg, span<const float>(partial_o),
                 span<const float>(partial_lse), out);
}

}  // namespace w57
