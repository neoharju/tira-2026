// Task 8 (Part VII Capstone): Fused single-layer Transformer decode mega-kernel.
// Executes all 7 decode stages in ONE persistent grid launch coordinated by PTX
// atom.release.gpu / ld.acquire.gpu SM-level event barriers:
//   RMSNorm -> INT8 QKV + RoPE + KV-append -> Multi-Head FA4 Attention ->
//   O-proj + Residual -> RMSNorm -> Gate/Up SwiGLU -> Down-proj + Residual.
#include <cuda_runtime.h>

#include <algorithm>
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kThreads = 128;  // 4 warps per CTA
constexpr float kLog2E = 1.4426950408889634074f;
constexpr float kRescaleTau = 8.0f;

__device__ __forceinline__ void capstone_barrier(int* barriers, int stage, int num_ctas) {
    __syncthreads();
    if (threadIdx.x == 0) {
        ptx::atom_add_release_gpu(&barriers[stage], 1);
        while (ptx::ld_acquire_gpu(&barriers[stage]) < num_ctas) {
            ptx::nanosleep_ns(64u);
        }
    }
    __syncthreads();
}

__device__ __forceinline__ void cta_rmsnorm(const float* in, const float* gamma, float* out, int d, float eps,
                                            float (&s_red)[4]) {
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;
    float sq = 0.0f;
    for (int i = tid; i < d; i += kThreads) {
        const float v = in[i];
        sq = fmaf(v, v, sq);
    }
#pragma unroll
    for (int off = 16; off > 0; off >>= 1) sq += __shfl_xor_sync(0xffffffffu, sq, off);
    if (lane == 0) s_red[warp] = sq;
    __syncthreads();
    if (tid == 0) {
        const float tot = s_red[0] + s_red[1] + s_red[2] + s_red[3];
        s_red[0] = ptx::rsqrt_nr(tot / static_cast<float>(d) + eps);
    }
    __syncthreads();
    const float inv = s_red[0];
    for (int i = tid; i < d; i += kThreads) {
        out[i] = in[i] * inv * gamma[i];
    }
}

__global__ void capstone_decode_megakernel(TransformerConfig cfg, span<const float> x_in,
                                           TransformerLayerWeights w, span<float> k_cache,
                                           span<float> v_cache, TransformerLayerScratch scratch,
                                           span<float> x_out, int num_ctas) {
    const int cta = static_cast<int>(blockIdx.x);
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;

    __shared__ float s_red[4];
    __shared__ float s_vec[512];  // caches hidden activation vectors for zero-repeat HBM reads

    const int d = cfg.d;
    const int ffn_dim = cfg.ffn_dim;
    float* k_slot = k_cache.data() + static_cast<std::size_t>(cfg.pos) * d;
    float* v_slot = v_cache.data() + static_cast<std::size_t>(cfg.pos) * d;

    // ---- Stage 0: Pre-Attention RMSNorm (CTA 0) ----
    if (cta == 0) {
        cta_rmsnorm(x_in.data(), w.gamma_attn.data(), scratch.h_norm.data(), d, cfg.eps, s_red);
    }
    capstone_barrier(scratch.barriers.data(), 0, num_ctas);

    // Cache h_norm in shared memory for all CTAs.
    for (int i = tid; i < d; i += kThreads) s_vec[i] = scratch.h_norm[i];
    __syncthreads();

    // ---- Stage 1: INT8 Quantized QKV Projection + Fused RoPE + KV Cache Append ----
    // Each CTA computes striped rows of [Q; K; V] (3*d rows). Each warp handles 1 row using 32-lane reduction!
    const int total_qkv_rows = 3 * d;
    const int warps_per_cta = kThreads >> 5;
    for (int row = cta * warps_per_cta + warp; row < total_qkv_rows; row += num_ctas * warps_per_cta) {
        const std::int8_t* w_row = w.w_qkv.data() + static_cast<std::size_t>(row) * d;
        float acc = 0.0f;
        for (int k = lane; k < d; k += 32) {
            acc = fmaf(s_vec[k], static_cast<float>(w_row[k]), acc);
        }
#pragma unroll
        for (int off = 16; off > 0; off >>= 1) acc += __shfl_xor_sync(0xffffffffu, acc, off);
        if (lane == 0) {
            const float val = acc * w.s_qkv[row];
            if (row < d) scratch.q_buf[row] = val;
            else if (row < 2 * d) k_slot[row - d] = val;
            else v_slot[row - 2 * d] = val;
        }
    }
    capstone_barrier(scratch.barriers.data(), 1, num_ctas);

    // Apply interleaved RoPE in-place to Q and newly appended K[pos], striped across CTAs.
    const int half_hd = cfg.head_dim >> 1;
    const int total_pairs = cfg.num_heads * half_hd;
    for (int idx = cta * kThreads + tid; idx < total_pairs; idx += num_ctas * kThreads) {
        const int h = idx / half_hd;
        const int p = idx % half_hd;
        const float c = w.cos_pos[p];
        const float s = w.sin_pos[p];
        const int base = h * cfg.head_dim + 2 * p;
        const float q0 = scratch.q_buf[base];
        const float q1 = scratch.q_buf[base + 1];
        scratch.q_buf[base] = fmaf(q0, c, -q1 * s);
        scratch.q_buf[base + 1] = fmaf(q0, s, q1 * c);
        const float k0 = k_slot[base];
        const float k1 = k_slot[base + 1];
        k_slot[base] = fmaf(k0, c, -k1 * s);
        k_slot[base + 1] = fmaf(k0, s, k1 * c);
    }
    capstone_barrier(scratch.barriers.data(), 2, num_ctas);

    // ---- Stage 2: Multi-Head Attention with FA4 Polynomial exp2 + Conditional Rescaling ----
    // Each CTA handles striped attention heads; warp 0 + warp 1 (64 threads) own head_dim = 64.
    const int seq_len = cfg.pos + 1;
    const float scale_log2e = kLog2E * rsqrtf(static_cast<float>(cfg.head_dim));
    for (int h = cta; h < cfg.num_heads; h += num_ctas) {
        const float q_elem = (tid < cfg.head_dim) ? scratch.q_buf[h * cfg.head_dim + tid] : 0.0f;
        float m_run = -1e20f;
        float l_run = 0.0f;
        float o_elem = 0.0f;
        for (int t = 0; t < seq_len; ++t) {
            const std::size_t off = (static_cast<std::size_t>(t) * cfg.num_heads + h) * cfg.head_dim;
            float dot = (tid < cfg.head_dim) ? (q_elem * k_cache[off + tid]) : 0.0f;
#pragma unroll
            for (int sh = 16; sh > 0; sh >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, sh);
            if (lane == 0) s_red[warp] = dot;
            __syncthreads();
            const float score = (s_red[0] + s_red[1] + s_red[2] + s_red[3]) * scale_log2e;
            // FA4 conditional online softmax rescaling + polynomial exp2 on FMA pipes!
            if (m_run <= -1e19f) {
                m_run = score;
            } else if (score > m_run + kRescaleTau) {
                const float alpha = ptx::fa4_poly_exp2(m_run - score);
                o_elem *= alpha;
                l_run *= alpha;
                m_run = score;
            }
            const float p = ptx::fa4_poly_exp2(score - m_run);
            if (tid < cfg.head_dim) {
                o_elem = fmaf(p, v_cache[off + tid], o_elem);
            }
            l_run += p;
            __syncthreads();
        }
        if (tid < cfg.head_dim) {
            scratch.attn_out[h * cfg.head_dim + tid] = o_elem / l_run;
        }
        __syncthreads();
    }
    capstone_barrier(scratch.barriers.data(), 3, num_ctas);

    // ---- Stage 3: Output Projection + First Residual Add ----
    for (int i = tid; i < d; i += kThreads) s_vec[i] = scratch.attn_out[i];
    __syncthreads();
    for (int row = cta * warps_per_cta + warp; row < d; row += num_ctas * warps_per_cta) {
        const float* wo = w.w_o.data() + static_cast<std::size_t>(row) * d;
        float acc = 0.0f;
        for (int k = lane; k < d; k += 32) acc = fmaf(s_vec[k], wo[k], acc);
#pragma unroll
        for (int off = 16; off > 0; off >>= 1) acc += __shfl_xor_sync(0xffffffffu, acc, off);
        if (lane == 0) scratch.x1[row] = acc + x_in[row];
    }
    capstone_barrier(scratch.barriers.data(), 4, num_ctas);

    // ---- Stage 4: Pre-FFN RMSNorm (CTA 0) ----
    if (cta == 0) {
        cta_rmsnorm(scratch.x1.data(), w.gamma_ffn.data(), scratch.h2.data(), d, cfg.eps, s_red);
    }
    capstone_barrier(scratch.barriers.data(), 5, num_ctas);

    // ---- Stage 5: Fused Gate + Up Projection + SwiGLU ----
    for (int i = tid; i < d; i += kThreads) s_vec[i] = scratch.h2[i];
    __syncthreads();
    for (int row = cta * warps_per_cta + warp; row < ffn_dim; row += num_ctas * warps_per_cta) {
        const float* wg = w.w_gate.data() + static_cast<std::size_t>(row) * d;
        const float* wu = w.w_up.data() + static_cast<std::size_t>(row) * d;
        float g = 0.0f;
        float u = 0.0f;
        for (int k = lane; k < d; k += 32) {
            const float hv = s_vec[k];
            g = fmaf(hv, wg[k], g);
            u = fmaf(hv, wu[k], u);
        }
#pragma unroll
        for (int off = 16; off > 0; off >>= 1) {
            g += __shfl_xor_sync(0xffffffffu, g, off);
            u += __shfl_xor_sync(0xffffffffu, u, off);
        }
        if (lane == 0) {
            const float sig = 1.0f / (1.0f + ptx::ex2_approx(-g * kLog2E));
            scratch.ffn_mid[row] = g * sig * u;
        }
    }
    capstone_barrier(scratch.barriers.data(), 6, num_ctas);

    // ---- Stage 6: Down Projection + Second Residual Add ----
    for (int i = tid; i < ffn_dim; i += kThreads) s_vec[i] = scratch.ffn_mid[i];
    __syncthreads();
    for (int row = cta * warps_per_cta + warp; row < d; row += num_ctas * warps_per_cta) {
        const float* wd = w.w_down.data() + static_cast<std::size_t>(row) * ffn_dim;
        float acc = 0.0f;
        for (int k = lane; k < ffn_dim; k += 32) acc = fmaf(s_vec[k], wd[k], acc);
#pragma unroll
        for (int off = 16; off > 0; off >>= 1) acc += __shfl_xor_sync(0xffffffffu, acc, off);
        if (lane == 0) x_out[row] = acc + scratch.x1[row];
    }
}

}  // namespace

void capstone_transformer_decode(cuda::stream_ref stream, TransformerConfig cfg,
                                 span<const float> x_in, const TransformerLayerWeights& w,
                                 span<float> k_cache, span<float> v_cache,
                                 TransformerLayerScratch scratch, span<float> x_out) {
    cudaMemsetAsync(scratch.barriers.data(), 0, scratch.barriers.size() * sizeof(int), stream.get());
    int sm_count = 4;
    cudaDeviceGetAttribute(&sm_count, cudaDevAttrMultiProcessorCount, 0);
    const int num_ctas = std::min(sm_count, std::max(cfg.num_heads, 4));
    const auto launch_cfg = cuda::make_config(cuda::block_dims<kThreads>(), cuda::grid_dims(num_ctas));
    cuda::launch(stream, launch_cfg, capstone_decode_megakernel, cfg, x_in, w, k_cache, v_cache, scratch, x_out,
                 num_ctas);
}

}  // namespace w57
