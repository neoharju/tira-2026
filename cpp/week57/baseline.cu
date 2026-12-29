// Unfused and naive baselines for Week 57 benchmarks.
#include <cmath>
#include <cuda/launch>

#include "tasks.hpp"

namespace w57::baseline {

namespace {

// ---- Task 1 unfused 4-pass baseline ----
__global__ void b_res_add_kernel(int n, span<const float> x, span<const float> res, span<float> out) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i < n) out[i] = x[i] + res[i];
}

__global__ void b_rmsnorm_kernel(int rows, int d, float eps, span<const float> in, span<const float> gamma,
                                 span<float> out) {
    const int row = static_cast<int>(blockIdx.x);
    if (row >= rows) return;
    float sq = 0.0f;
    for (int j = threadIdx.x; j < d; j += blockDim.x) {
        const float v = in[row * d + j];
        sq += v * v;
    }
    for (int off = 16; off > 0; off >>= 1) sq += __shfl_xor_sync(0xffffffffu, sq, off);
    __shared__ float ws[8];
    if ((threadIdx.x & 31) == 0) ws[threadIdx.x >> 5] = sq;
    __syncthreads();
    if (threadIdx.x == 0) {
        float tot = 0.0f;
        for (int w = 0; w < static_cast<int>(blockDim.x >> 5); ++w) tot += ws[w];
        ws[0] = rsqrtf(tot / static_cast<float>(d) + eps);
    }
    __syncthreads();
    const float inv = ws[0];
    for (int j = threadIdx.x; j < d; j += blockDim.x) {
        out[row * d + j] = in[row * d + j] * inv * gamma[j];
    }
}

__global__ void b_rope_kernel(int rows, int d, span<const float> cos_t, span<const float> sin_t, span<float> q) {
    const int row = static_cast<int>(blockIdx.x);
    const int half_d = d / 2;
    if (row >= rows) return;
    for (int k = threadIdx.x; k < half_d; k += blockDim.x) {
        const float x0 = q[row * d + 2 * k];
        const float x1 = q[row * d + 2 * k + 1];
        const float c = cos_t[row * half_d + k];
        const float s = sin_t[row * half_d + k];
        q[row * d + 2 * k] = x0 * c - x1 * s;
        q[row * d + 2 * k + 1] = x0 * s + x1 * c;
    }
}

__global__ void b_quant_kv_kernel(int rows, int d, span<const float> q, span<std::int8_t> kv_i8,
                                  span<float> kv_sc) {
    const int row = static_cast<int>(blockIdx.x);
    if (row >= rows) return;
    float amax = 0.0f;
    for (int j = threadIdx.x; j < d; j += blockDim.x) amax = fmaxf(amax, fabsf(q[row * d + j]));
    for (int off = 16; off > 0; off >>= 1) amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, off));
    __shared__ float wm[8];
    if ((threadIdx.x & 31) == 0) wm[threadIdx.x >> 5] = amax;
    __syncthreads();
    if (threadIdx.x == 0) {
        float m = 0.0f;
        for (int w = 0; w < static_cast<int>(blockDim.x >> 5); ++w) m = fmaxf(m, wm[w]);
        wm[0] = m > 0.0f ? (m / 127.0f) : 1.0f;
        kv_sc[row] = wm[0];
    }
    __syncthreads();
    const float inv_s = 1.0f / wm[0];
    for (int j = threadIdx.x; j < d; j += blockDim.x) {
        const float v = rintf(fminf(fmaxf(q[row * d + j] * inv_s, -127.0f), 127.0f));
        kv_i8[row * d + j] = static_cast<std::int8_t>(v);
    }
}

// ---- Task 2/3 naive attention baseline (1 thread per query row, no tiling/Tensor Cores) ----
__global__ void naive_attn_kernel(int bh, int seq_len, int head_dim, bool causal,
                                  span<const half> q, span<const half> k, span<const half> v, span<float> o) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= bh * seq_len) return;
    const int b = idx / seq_len;
    const int row = idx % seq_len;
    const int base = b * seq_len * head_dim;
    const float scale = rsqrtf(static_cast<float>(head_dim));
    const int limit = causal ? (row + 1) : seq_len;

    float m = -1e20f;
    for (int col = 0; col < limit; ++col) {
        float dot = 0.0f;
        for (int d = 0; d < head_dim; ++d) {
            dot = fmaf(__half2float(q[base + row * head_dim + d]), __half2float(k[base + col * head_dim + d]), dot);
        }
        m = fmaxf(m, dot * scale);
    }
    float l = 0.0f;
    for (int d = 0; d < head_dim; ++d) o[base + row * head_dim + d] = 0.0f;
    for (int col = 0; col < limit; ++col) {
        float dot = 0.0f;
        for (int d = 0; d < head_dim; ++d) {
            dot = fmaf(__half2float(q[base + row * head_dim + d]), __half2float(k[base + col * head_dim + d]), dot);
        }
        const float p = expf(dot * scale - m);
        l += p;
        for (int d = 0; d < head_dim; ++d) {
            o[base + row * head_dim + d] += p * __half2float(v[base + col * head_dim + d]);
        }
    }
    const float inv_l = 1.0f / l;
    for (int d = 0; d < head_dim; ++d) o[base + row * head_dim + d] *= inv_l;
}

// ---- Task 4 unsplit single-CTA FlashMLA baseline ----
__global__ void mla_unsplit_kernel(MlaConfig cfg, span<const float> q, span<const float> kv_cache,
                                   span<const int> block_table, span<const int> seq_lens, span<float> out) {
    const int bh = static_cast<int>(blockIdx.x);
    const int b = bh / cfg.num_heads;
    const int h = bh % cfg.num_heads;
    const int tid = static_cast<int>(threadIdx.x);
    const int d_total = cfg.d_latent + cfg.d_rope;
    const int seq = seq_lens[b];
    const float scale = rsqrtf(static_cast<float>(d_total));
    const float* q_ptr = &q[(b * cfg.num_heads + h) * d_total];

    // 1 thread per latent output element (sequential over entire sequence on a single SM).
    if (tid >= cfg.d_latent) return;
    float m = -1e20f;
    float l = 0.0f;
    float acc = 0.0f;
    for (int t = 0; t < seq; ++t) {
        const int blk = block_table[b * cfg.max_blocks + (t >> 6)];
        const int off = t & 63;
        const float* kv_ptr = &kv_cache[(static_cast<std::size_t>(blk) * 64 + off) * d_total];
        float dot = 0.0f;
        for (int d = 0; d < d_total; ++d) dot = fmaf(q_ptr[d], kv_ptr[d], dot);
        const float s = dot * scale;
        const float m_new = fmaxf(m, s);
        const float alpha = expf(m - m_new);
        const float p = expf(s - m_new);
        acc = fmaf(p, kv_ptr[tid], acc * alpha);
        l = l * alpha + p;
        m = m_new;
    }
    out[(b * cfg.num_heads + h) * cfg.d_latent + tid] = acc / l;
}

// ---- Task 5 naive per-draft-node tree attention baseline ----
__global__ void spec_tree_naive_kernel(int num_heads, int prefix_len, int tree_len, int head_dim,
                                       span<const float> q_tree, span<const float> k_prefix,
                                       span<const float> v_prefix, span<const float> k_tree,
                                       span<const float> v_tree, span<const std::uint64_t> tree_mask,
                                       span<float> out_tree) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= num_heads * tree_len) return;
    const int h = idx / tree_len;
    const int ti = idx % tree_len;
    const float scale = rsqrtf(static_cast<float>(head_dim));
    const float* q_row = &q_tree[(h * tree_len + ti) * head_dim];
    float* o_row = &out_tree[(h * tree_len + ti) * head_dim];
    const std::uint64_t mask = tree_mask[ti];

    float m = -1e20f;
    float l = 0.0f;
    for (int d = 0; d < head_dim; ++d) o_row[d] = 0.0f;

    for (int p = 0; p < prefix_len; ++p) {
        const float* k_row = &k_prefix[(h * prefix_len + p) * head_dim];
        const float* v_row = &v_prefix[(h * prefix_len + p) * head_dim];
        float dot = 0.0f;
        for (int d = 0; d < head_dim; ++d) dot = fmaf(q_row[d], k_row[d], dot);
        const float s = dot * scale;
        const float m_new = fmaxf(m, s);
        const float alpha = expf(m - m_new);
        const float w = expf(s - m_new);
        for (int d = 0; d < head_dim; ++d) o_row[d] = fmaf(w, v_row[d], o_row[d] * alpha);
        l = l * alpha + w;
        m = m_new;
    }
    for (int j = 0; j < tree_len; ++j) {
        if (((mask >> j) & 1ull) == 0ull) continue;
        const float* k_row = &k_tree[(h * tree_len + j) * head_dim];
        const float* v_row = &v_tree[(h * tree_len + j) * head_dim];
        float dot = 0.0f;
        for (int d = 0; d < head_dim; ++d) dot = fmaf(q_row[d], k_row[d], dot);
        const float s = dot * scale;
        const float m_new = fmaxf(m, s);
        const float alpha = expf(m - m_new);
        const float w = expf(s - m_new);
        for (int d = 0; d < head_dim; ++d) o_row[d] = fmaf(w, v_row[d], o_row[d] * alpha);
        l = l * alpha + w;
        m = m_new;
    }
    const float inv_l = 1.0f / l;
    for (int d = 0; d < head_dim; ++d) o_row[d] *= inv_l;
}

// ---- Task 6 multi-kernel launch chain baseline ----
__global__ void mpk_b_norm(const float* x, const float* gamma, float* out, int d, float eps) {
    float sq = 0.0f;
    for (int i = threadIdx.x; i < d; i += blockDim.x) sq = fmaf(x[i], x[i], sq);
    for (int off = 16; off > 0; off >>= 1) sq += __shfl_xor_sync(0xffffffffu, sq, off);
    __shared__ float ws[4];
    if ((threadIdx.x & 31) == 0) ws[threadIdx.x >> 5] = sq;
    __syncthreads();
    if (threadIdx.x == 0) {
        float t = 0.0f;
        for (int w = 0; w < static_cast<int>(blockDim.x >> 5); ++w) t += ws[w];
        ws[0] = rsqrtf(t / static_cast<float>(d) + eps);
    }
    __syncthreads();
    const float inv = ws[0];
    for (int i = threadIdx.x; i < d; i += blockDim.x) out[i] = x[i] * inv * gamma[i];
}

__global__ void mpk_b_proj(const float* h, const float* w_gate, const float* w_up,
                           float* gate_out, float* up_out, int d, int ffn_dim) {
    const int row = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (row >= ffn_dim) return;
    float g = 0.0f, u = 0.0f;
    const float* wg = w_gate + static_cast<std::size_t>(row) * d;
    const float* wu = w_up + static_cast<std::size_t>(row) * d;
    for (int k = 0; k < d; ++k) {
        g = fmaf(h[k], wg[k], g);
        u = fmaf(h[k], wu[k], u);
    }
    gate_out[row] = g;
    up_out[row] = u;
}

__global__ void mpk_b_swiglu(const float* gate, const float* up, float* out, int ffn_dim) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= ffn_dim) return;
    const float g = gate[i];
    out[i] = (g / (1.0f + expf(-g))) * up[i];
}

// ---- Task 7 unvectorized stall-heavy attention decode baseline ----
__global__ void naive_decode_attn_kernel(int num_heads, int seq_len, int head_dim,
                                         span<const float> q, span<const float> k, span<const float> v,
                                         span<float> out) {
    const int h = static_cast<int>(blockIdx.x);
    const int tid = static_cast<int>(threadIdx.x);
    if (h >= num_heads || tid >= head_dim) return;
    const float scale = rsqrtf(static_cast<float>(head_dim));
    const float* q_h = &q[h * head_dim];
    const float* k_h = &k[static_cast<std::size_t>(h) * seq_len * head_dim];
    const float* v_h = &v[static_cast<std::size_t>(h) * seq_len * head_dim];

    float m = -1e20f;
    float l = 0.0f;
    float acc = 0.0f;
    for (int t = 0; t < seq_len; ++t) {
        // Deliberately unvectorized scalar dot product per thread causing heavy LDG scoreboard stalls.
        float dot = 0.0f;
        for (int d = 0; d < head_dim; ++d) dot += q_h[d] * k_h[static_cast<std::size_t>(t) * head_dim + d];
        const float s = dot * scale;
        const float m_new = fmaxf(m, s);
        const float alpha = expf(m - m_new);
        const float p = expf(s - m_new);
        acc = acc * alpha + p * v_h[static_cast<std::size_t>(t) * head_dim + tid];
        l = l * alpha + p;
        m = m_new;
    }
    out[h * head_dim + tid] = acc / l;
}

// ---- Task 8 unfused multi-kernel Transformer layer baseline ----
__global__ void cap_b_qkv_i8(int d, const float* h, const std::int8_t* w_qkv, const float* s_qkv,
                             float* q_out, float* k_slot, float* v_slot) {
    const int row = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (row >= 3 * d) return;
    float acc = 0.0f;
    const std::int8_t* w_row = w_qkv + static_cast<std::size_t>(row) * d;
    for (int k = 0; k < d; ++k) acc = fmaf(h[k], static_cast<float>(w_row[k]), acc);
    const float val = acc * s_qkv[row];
    if (row < d) q_out[row] = val;
    else if (row < 2 * d) k_slot[row - d] = val;
    else v_slot[row - 2 * d] = val;
}

__global__ void cap_b_rope_inplace(int num_heads, int head_dim, const float* cos_p, const float* sin_p,
                                   float* q, float* k_slot) {
    const int half = head_dim / 2;
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= num_heads * half) return;
    const int h = idx / half;
    const int p = idx % half;
    const float c = cos_p[p];
    const float s = sin_p[p];
    const int base = h * head_dim + 2 * p;
    const float q0 = q[base], q1 = q[base + 1];
    q[base] = q0 * c - q1 * s;
    q[base + 1] = q0 * s + q1 * c;
    const float k0 = k_slot[base], k1 = k_slot[base + 1];
    k_slot[base] = k0 * c - k1 * s;
    k_slot[base + 1] = k0 * s + k1 * c;
}

__global__ void cap_b_attn(int num_heads, int head_dim, int len, const float* q,
                           const float* k_cache, const float* v_cache, int max_seq, float* attn_out) {
    const int h = static_cast<int>(blockIdx.x);
    const int d_idx = static_cast<int>(threadIdx.x);
    if (h >= num_heads || d_idx >= head_dim) return;
    const float scale = rsqrtf(static_cast<float>(head_dim));
    const float* qh = q + h * head_dim;
    float m = -1e20f, l = 0.0f, acc = 0.0f;
    for (int t = 0; t < len; ++t) {
        const float* kh = k_cache + (static_cast<std::size_t>(t) * num_heads + h) * head_dim;
        const float* vh = v_cache + (static_cast<std::size_t>(t) * num_heads + h) * head_dim;
        float dot = 0.0f;
        for (int e = 0; e < head_dim; ++e) dot = fmaf(qh[e], kh[e], dot);
        const float s = dot * scale;
        const float m_new = fmaxf(m, s);
        const float alpha = expf(m - m_new);
        const float p = expf(s - m_new);
        acc = fmaf(p, vh[d_idx], acc * alpha);
        l = l * alpha + p;
        m = m_new;
    }
    (void)max_seq;
    attn_out[h * head_dim + d_idx] = acc / l;
}

__global__ void cap_b_matvec_res(int out_dim, int in_dim, const float* in, const float* w, const float* res,
                                 float* out) {
    const int row = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (row >= out_dim) return;
    float acc = 0.0f;
    const float* wr = w + static_cast<std::size_t>(row) * in_dim;
    for (int k = 0; k < in_dim; ++k) acc = fmaf(in[k], wr[k], acc);
    out[row] = acc + res[row];
}

__global__ void cap_b_ffn_swiglu(int d, int ffn_dim, const float* h2, const float* w_gate, const float* w_up,
                                 float* ffn_mid) {
    const int row = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (row >= ffn_dim) return;
    float g = 0.0f, u = 0.0f;
    const float* wg = w_gate + static_cast<std::size_t>(row) * d;
    const float* wu = w_up + static_cast<std::size_t>(row) * d;
    for (int k = 0; k < d; ++k) {
        g = fmaf(h2[k], wg[k], g);
        u = fmaf(h2[k], wu[k], u);
    }
    ffn_mid[row] = (g / (1.0f + expf(-g))) * u;
}

}  // namespace

void unfused_norm_rope_kv(cuda::stream_ref stream, int rows, int d, float eps,
                          span<const float> x, span<const float> residual, span<const float> gamma,
                          span<const float> cos_table, span<const float> sin_table,
                          span<float> residual_out, span<float> q_out,
                          span<std::int8_t> kv_int8, span<float> kv_scales) {
    const int n = rows * d;
    cuda::launch(stream, cuda::distribute<256>(n), b_res_add_kernel, n, x, residual, residual_out);
    const auto rcfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(rows));
    cuda::launch(stream, rcfg, b_rmsnorm_kernel, rows, d, eps, span<const float>(residual_out), gamma, q_out);
    cuda::launch(stream, rcfg, b_rope_kernel, rows, d, cos_table, sin_table, q_out);
    cuda::launch(stream, rcfg, b_quant_kv_kernel, rows, d, span<const float>(q_out), kv_int8, kv_scales);
}

void naive_attn_fwd(cuda::stream_ref stream, int bh, int seq_len, int head_dim, bool causal,
                    span<const half> q, span<const half> k, span<const half> v, span<float> o) {
    cuda::launch(stream, cuda::distribute<128>(static_cast<std::size_t>(bh) * seq_len),
                 naive_attn_kernel, bh, seq_len, head_dim, causal, q, k, v, o);
}

void flash_mla_unsplit(cuda::stream_ref stream, MlaConfig cfg,
                       span<const float> q, span<const float> kv_cache,
                       span<const int> block_table, span<const int> seq_lens, span<float> out) {
    const auto launch_cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(cfg.batch * cfg.num_heads));
    cuda::launch(stream, launch_cfg, mla_unsplit_kernel, cfg, q, kv_cache, block_table, seq_lens, out);
}

void spec_tree_naive(cuda::stream_ref stream, int num_heads, int prefix_len, int tree_len, int head_dim,
                     span<const float> q_tree, span<const float> k_prefix, span<const float> v_prefix,
                     span<const float> k_tree, span<const float> v_tree,
                     span<const std::uint64_t> tree_mask, span<float> out_tree) {
    cuda::launch(stream, cuda::distribute<64>(static_cast<std::size_t>(num_heads) * tree_len),
                 spec_tree_naive_kernel, num_heads, prefix_len, tree_len, head_dim,
                 q_tree, k_prefix, v_prefix, k_tree, v_tree, tree_mask, out_tree);
}

void mpk_multi_kernel(cuda::stream_ref stream, const MpkRequest* requests, int num_requests) {
    for (int r = 0; r < num_requests; ++r) {
        const auto& req = requests[r];
        cuda::launch(stream, cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(1)),
                     mpk_b_norm, req.x, req.gamma, req.norm_scratch, req.d, req.eps);
        cuda::launch(stream, cuda::distribute<128>(req.ffn_dim),
                     mpk_b_proj, req.norm_scratch, req.w_gate, req.w_up,
                     req.gate_scratch, req.up_scratch, req.d, req.ffn_dim);
        cuda::launch(stream, cuda::distribute<128>(req.ffn_dim),
                     mpk_b_swiglu, req.gate_scratch, req.up_scratch, req.out, req.ffn_dim);
    }
}

void naive_decode_attn(cuda::stream_ref stream, int num_heads, int seq_len, int head_dim,
                       span<const float> q, span<const float> k, span<const float> v, span<float> out) {
    const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(num_heads));
    cuda::launch(stream, cfg, naive_decode_attn_kernel, num_heads, seq_len, head_dim, q, k, v, out);
}

void unfused_transformer_decode(cuda::stream_ref stream, TransformerConfig cfg,
                                span<const float> x_in, const TransformerLayerWeights& w,
                                span<float> k_cache, span<float> v_cache,
                                TransformerLayerScratch scratch, span<float> x_out) {
    float* k_slot = k_cache.data() + static_cast<std::size_t>(cfg.pos) * cfg.d;
    float* v_slot = v_cache.data() + static_cast<std::size_t>(cfg.pos) * cfg.d;
    cuda::launch(stream, cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(1)),
                 mpk_b_norm, x_in.data(), w.gamma_attn.data(), scratch.h_norm.data(), cfg.d, cfg.eps);
    cuda::launch(stream, cuda::distribute<128>(3 * cfg.d),
                 cap_b_qkv_i8, cfg.d, scratch.h_norm.data(), w.w_qkv.data(), w.s_qkv.data(),
                 scratch.q_buf.data(), k_slot, v_slot);
    cuda::launch(stream, cuda::distribute<128>(cfg.d / 2),
                 cap_b_rope_inplace, cfg.num_heads, cfg.head_dim, w.cos_pos.data(), w.sin_pos.data(),
                 scratch.q_buf.data(), k_slot);
    cuda::launch(stream, cuda::make_config(cuda::block_dims<64>(), cuda::grid_dims(cfg.num_heads)),
                 cap_b_attn, cfg.num_heads, cfg.head_dim, cfg.pos + 1, scratch.q_buf.data(),
                 k_cache.data(), v_cache.data(), cfg.max_seq, scratch.attn_out.data());
    cuda::launch(stream, cuda::distribute<128>(cfg.d),
                 cap_b_matvec_res, cfg.d, cfg.d, scratch.attn_out.data(), w.w_o.data(), x_in.data(), scratch.x1.data());
    cuda::launch(stream, cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(1)),
                 mpk_b_norm, scratch.x1.data(), w.gamma_ffn.data(), scratch.h2.data(), cfg.d, cfg.eps);
    cuda::launch(stream, cuda::distribute<128>(cfg.ffn_dim),
                 cap_b_ffn_swiglu, cfg.d, cfg.ffn_dim, scratch.h2.data(), w.w_gate.data(), w.w_up.data(),
                 scratch.ffn_mid.data());
    cuda::launch(stream, cuda::distribute<128>(cfg.d),
                 cap_b_matvec_res, cfg.d, cfg.ffn_dim, scratch.ffn_mid.data(), w.w_down.data(),
                 scratch.x1.data(), x_out.data());
}

}  // namespace w57::baseline
