// Honest unfused & unoptimized GPU baselines for Week 57 benchmarks.
#include <cmath>
#include <cuda/buffer>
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

// ---- Task 2/3 honest unfused standard 3-kernel attention baseline ----
// Materializes S = Q*K^T / sqrt(d) [bh, seq, seq] in HBM, applies row softmax in-place -> P,
// then computes O = P*V via 32x32 shared-memory tiled CUDA-core GEMM.
__global__ void b_qk_tiled_kernel(int seq_len, int head_dim, bool causal,
                                  const half* __restrict__ q, const half* __restrict__ k,
                                  float* __restrict__ s_mat) {
    constexpr int T = 32;
    __shared__ float sq[T][T + 1];
    __shared__ float sk[T][T + 1];
    const int tx = static_cast<int>(threadIdx.x);  // 0..15 -> 2 cols
    const int ty = static_cast<int>(threadIdx.y);  // 0..15 -> 2 rows
    const int bh = static_cast<int>(blockIdx.z);
    const int bm = static_cast<int>(blockIdx.y) * T;
    const int bn = static_cast<int>(blockIdx.x) * T;
    const int r0 = ty * 2, r1 = r0 + 1;
    const int c0 = tx * 2, c1 = c0 + 1;

    const std::size_t qk_off = static_cast<std::size_t>(bh) * seq_len * head_dim;
    const std::size_t s_off = static_cast<std::size_t>(bh) * seq_len * seq_len;

    if (causal && bn > bm + T - 1) {
        s_mat[s_off + (bm + r0) * seq_len + bn + c0] = -1e20f;
        s_mat[s_off + (bm + r0) * seq_len + bn + c1] = -1e20f;
        s_mat[s_off + (bm + r1) * seq_len + bn + c0] = -1e20f;
        s_mat[s_off + (bm + r1) * seq_len + bn + c1] = -1e20f;
        return;
    }

    float acc00 = 0.0f, acc01 = 0.0f, acc10 = 0.0f, acc11 = 0.0f;
    for (int d0 = 0; d0 < head_dim; d0 += T) {
        sq[r0][c0] = __half2float(q[qk_off + (bm + r0) * head_dim + d0 + c0]);
        sq[r0][c1] = __half2float(q[qk_off + (bm + r0) * head_dim + d0 + c1]);
        sq[r1][c0] = __half2float(q[qk_off + (bm + r1) * head_dim + d0 + c0]);
        sq[r1][c1] = __half2float(q[qk_off + (bm + r1) * head_dim + d0 + c1]);

        sk[r0][c0] = __half2float(k[qk_off + (bn + r0) * head_dim + d0 + c0]);
        sk[r0][c1] = __half2float(k[qk_off + (bn + r0) * head_dim + d0 + c1]);
        sk[r1][c0] = __half2float(k[qk_off + (bn + r1) * head_dim + d0 + c0]);
        sk[r1][c1] = __half2float(k[qk_off + (bn + r1) * head_dim + d0 + c1]);
        __syncthreads();
#pragma unroll
        for (int e = 0; e < T; ++e) {
            const float q0 = sq[r0][e], q1 = sq[r1][e];
            const float k0 = sk[c0][e], k1 = sk[c1][e];
            acc00 = fmaf(q0, k0, acc00);
            acc01 = fmaf(q0, k1, acc01);
            acc10 = fmaf(q1, k0, acc10);
            acc11 = fmaf(q1, k1, acc11);
        }
        __syncthreads();
    }
    const float sc = rsqrtf(static_cast<float>(head_dim));
    const int gr0 = bm + r0, gr1 = bm + r1;
    const int gc0 = bn + c0, gc1 = bn + c1;
    s_mat[s_off + gr0 * seq_len + gc0] = (causal && gc0 > gr0) ? -1e20f : acc00 * sc;
    s_mat[s_off + gr0 * seq_len + gc1] = (causal && gc1 > gr0) ? -1e20f : acc01 * sc;
    s_mat[s_off + gr1 * seq_len + gc0] = (causal && gc0 > gr1) ? -1e20f : acc10 * sc;
    s_mat[s_off + gr1 * seq_len + gc1] = (causal && gc1 > gr1) ? -1e20f : acc11 * sc;
}

__global__ void b_softmax_rows_kernel(int seq_len, bool causal, float* __restrict__ s_mat) {
    const int row = static_cast<int>(blockIdx.x);
    const int bh = static_cast<int>(blockIdx.y);
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;
    float* row_ptr = s_mat + (static_cast<std::size_t>(bh) * seq_len + row) * seq_len;
    const int limit = causal ? (row + 1) : seq_len;

    __shared__ float ws_max[4];
    __shared__ float ws_sum[4];
    __shared__ float s_row_max;
    __shared__ float s_inv_l;
    float m = -1e20f;
    for (int c = tid; c < limit; c += 128) m = fmaxf(m, row_ptr[c]);
#pragma unroll
    for (int off = 16; off > 0; off >>= 1) m = fmaxf(m, __shfl_xor_sync(0xffffffffu, m, off));
    if (lane == 0) ws_max[warp] = m;
    __syncthreads();
    if (tid == 0) s_row_max = fmaxf(fmaxf(ws_max[0], ws_max[1]), fmaxf(ws_max[2], ws_max[3]));
    __syncthreads();
    const float row_max = s_row_max;

    float l = 0.0f;
    for (int c = tid; c < limit; c += 128) {
        const float p = __expf(row_ptr[c] - row_max);
        row_ptr[c] = p;
        l += p;
    }
    for (int c = limit + tid; c < seq_len; c += 128) row_ptr[c] = 0.0f;
#pragma unroll
    for (int off = 16; off > 0; off >>= 1) l += __shfl_xor_sync(0xffffffffu, l, off);
    if (lane == 0) ws_sum[warp] = l;
    __syncthreads();
    if (tid == 0) s_inv_l = 1.0f / (ws_sum[0] + ws_sum[1] + ws_sum[2] + ws_sum[3]);
    __syncthreads();
    const float inv_l = s_inv_l;

    for (int c = tid; c < limit; c += 128) row_ptr[c] *= inv_l;
}

__global__ void b_pv_tiled_kernel(int seq_len, int head_dim, bool causal,
                                  const float* __restrict__ p_mat, const half* __restrict__ v,
                                  float* __restrict__ o) {
    constexpr int T = 32;
    __shared__ float sp[T][T + 1];
    __shared__ float sv[T][T + 1];
    const int tx = static_cast<int>(threadIdx.x);
    const int ty = static_cast<int>(threadIdx.y);
    const int bh = static_cast<int>(blockIdx.z);
    const int bm = static_cast<int>(blockIdx.y) * T;
    const int bn = static_cast<int>(blockIdx.x) * T;
    const int r0 = ty * 2, r1 = r0 + 1;
    const int c0 = tx * 2, c1 = c0 + 1;

    const std::size_t p_off = static_cast<std::size_t>(bh) * seq_len * seq_len;
    const std::size_t vo_off = static_cast<std::size_t>(bh) * seq_len * head_dim;
    const int k_limit = causal ? min(seq_len, bm + T) : seq_len;

    float acc00 = 0.0f, acc01 = 0.0f, acc10 = 0.0f, acc11 = 0.0f;
    for (int k0 = 0; k0 < k_limit; k0 += T) {
        sp[r0][c0] = p_mat[p_off + (bm + r0) * seq_len + k0 + c0];
        sp[r0][c1] = p_mat[p_off + (bm + r0) * seq_len + k0 + c1];
        sp[r1][c0] = p_mat[p_off + (bm + r1) * seq_len + k0 + c0];
        sp[r1][c1] = p_mat[p_off + (bm + r1) * seq_len + k0 + c1];

        sv[r0][c0] = __half2float(v[vo_off + (k0 + r0) * head_dim + bn + c0]);
        sv[r0][c1] = __half2float(v[vo_off + (k0 + r0) * head_dim + bn + c1]);
        sv[r1][c0] = __half2float(v[vo_off + (k0 + r1) * head_dim + bn + c0]);
        sv[r1][c1] = __half2float(v[vo_off + (k0 + r1) * head_dim + bn + c1]);
        __syncthreads();
#pragma unroll
        for (int e = 0; e < T; ++e) {
            const float p0 = sp[r0][e], p1 = sp[r1][e];
            const float v0 = sv[e][c0], v1 = sv[e][c1];
            acc00 = fmaf(p0, v0, acc00);
            acc01 = fmaf(p0, v1, acc01);
            acc10 = fmaf(p1, v0, acc10);
            acc11 = fmaf(p1, v1, acc11);
        }
        __syncthreads();
    }
    o[vo_off + (bm + r0) * head_dim + bn + c0] = acc00;
    o[vo_off + (bm + r0) * head_dim + bn + c1] = acc01;
    o[vo_off + (bm + r1) * head_dim + bn + c0] = acc10;
    o[vo_off + (bm + r1) * head_dim + bn + c1] = acc11;
}

// ---- Task 4 honest cooperative single-CTA unsplit FlashMLA baseline ----
// Uses 1 CTA (128 threads) per (batch, head) with cooperative Q.K reduction (no redundant dot!),
// leaving most SMs idle on low-batch long-context decode (demonstrating the true Split-KV gain).
__global__ void mla_unsplit_kernel(MlaConfig cfg, span<const float> q, span<const float> kv_cache,
                                   span<const int> block_table, span<const int> seq_lens, span<float> out) {
    const int bh = static_cast<int>(blockIdx.x);
    const int b = bh / cfg.num_heads;
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;
    const int d_lat = cfg.d_latent;
    const int d_tot = d_lat + cfg.d_rope;
    const int seq = seq_lens[b];
    const float scale = rsqrtf(static_cast<float>(d_tot));

    __shared__ float q_sh[256];
    __shared__ float ws[4];
    __shared__ float s_score;
    const float* q_ptr = &q[static_cast<std::size_t>(bh) * d_tot];
    for (int d = tid; d < d_tot; d += 128) q_sh[d] = q_ptr[d];
    __syncthreads();

    float m = -1e20f;
    float l = 0.0f;
    float acc = 0.0f;
    for (int t = 0; t < seq; ++t) {
        const int blk = block_table[b * cfg.max_blocks + (t >> 6)];
        const int off = t & 63;
        const float* kv_ptr = &kv_cache[(static_cast<std::size_t>(blk) * 64 + off) * d_tot];
        float dot = 0.0f;
        for (int d = tid; d < d_tot; d += 128) dot = fmaf(q_sh[d], kv_ptr[d], dot);
#pragma unroll
        for (int sh = 16; sh > 0; sh >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, sh);
        if (lane == 0) ws[warp] = dot;
        __syncthreads();
        if (tid == 0) s_score = (ws[0] + ws[1] + ws[2] + ws[3]) * scale;
        __syncthreads();

        const float s = s_score;
        const float m_new = fmaxf(m, s);
        const float alpha = (m > -1e19f) ? __expf(m - m_new) : 0.0f;
        const float p = __expf(s - m_new);
        if (tid < d_lat) acc = fmaf(p, kv_ptr[tid], acc * alpha);
        l = l * alpha + p;
        m = m_new;
    }
    if (tid < d_lat) out[static_cast<std::size_t>(bh) * d_lat + tid] = (l > 0.0f) ? (acc / l) : 0.0f;
}

// ---- Task 5 honest unbatched per-draft-node tree attention baseline ----
// 1 warp per (head, draft_token): keeps Q and O in registers (no redundant HBM RMW!), but streams
// the KV prefix independently per draft token without CTA-level prefix sharing across the tree.
__global__ void spec_tree_naive_kernel(int num_heads, int prefix_len, int tree_len, int head_dim,
                                       span<const float> q_tree, span<const float> k_prefix,
                                       span<const float> v_prefix, span<const float> k_tree,
                                       span<const float> v_tree, span<const std::uint64_t> tree_mask,
                                       span<float> out_tree) {
    (void)head_dim;
    const int warp_id = static_cast<int>((blockIdx.x * blockDim.x + threadIdx.x) >> 5);
    const int lane = static_cast<int>(threadIdx.x & 31);
    if (warp_id >= num_heads * tree_len) return;
    const int h = warp_id / tree_len;
    const int ti = warp_id % tree_len;
    const float scale = 0.125f;  // 1 / sqrt(64)

    const float* q_row = &q_tree[(static_cast<std::size_t>(h) * tree_len + ti) * 64];
    const float q0 = q_row[lane * 2], q1 = q_row[lane * 2 + 1];
    const std::uint64_t mask = tree_mask[ti];

    float m = -1e20f;
    float l = 0.0f;
    float o0 = 0.0f, o1 = 0.0f;

    const float* kp_base = &k_prefix[static_cast<std::size_t>(h) * prefix_len * 64];
    const float* vp_base = &v_prefix[static_cast<std::size_t>(h) * prefix_len * 64];
    for (int p = 0; p < prefix_len; ++p) {
        const float* k_row = kp_base + static_cast<std::size_t>(p) * 64;
        const float* v_row = vp_base + static_cast<std::size_t>(p) * 64;
        float dot = fmaf(q0, k_row[lane * 2], q1 * k_row[lane * 2 + 1]);
#pragma unroll
        for (int off = 16; off > 0; off >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, off);
        const float s = dot * scale;
        const float m_new = fmaxf(m, s);
        const float alpha = (m > -1e19f) ? __expf(m - m_new) : 0.0f;
        const float w = __expf(s - m_new);
        o0 = fmaf(w, v_row[lane * 2], o0 * alpha);
        o1 = fmaf(w, v_row[lane * 2 + 1], o1 * alpha);
        l = l * alpha + w;
        m = m_new;
    }

    const float* kt_base = &k_tree[static_cast<std::size_t>(h) * tree_len * 64];
    const float* vt_base = &v_tree[static_cast<std::size_t>(h) * tree_len * 64];
    for (int j = 0; j < tree_len; ++j) {
        if (((mask >> j) & 1ull) == 0ull) continue;
        const float* k_row = kt_base + static_cast<std::size_t>(j) * 64;
        const float* v_row = vt_base + static_cast<std::size_t>(j) * 64;
        float dot = fmaf(q0, k_row[lane * 2], q1 * k_row[lane * 2 + 1]);
#pragma unroll
        for (int off = 16; off > 0; off >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, off);
        const float s = dot * scale;
        const float m_new = fmaxf(m, s);
        const float alpha = (m > -1e19f) ? __expf(m - m_new) : 0.0f;
        const float w = __expf(s - m_new);
        o0 = fmaf(w, v_row[lane * 2], o0 * alpha);
        o1 = fmaf(w, v_row[lane * 2 + 1], o1 * alpha);
        l = l * alpha + w;
        m = m_new;
    }
    const float inv_l = 1.0f / l;
    float* o_row = &out_tree[(static_cast<std::size_t>(h) * tree_len + ti) * 64];
    o_row[lane * 2] = o0 * inv_l;
    o_row[lane * 2 + 1] = o1 * inv_l;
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

// ---- Task 7 honest cooperative scalar attention decode baseline ----
// 1 CTA (128 threads) per head, cooperative Q.K dot (no 128x redundant dot!), but scalar 32-bit
// LDGs, zero prefetching, and two __syncthreads() per token causing long-scoreboard & barrier stalls.
__global__ void naive_decode_attn_kernel(int num_heads, int seq_len, int head_dim,
                                         span<const float> q, span<const float> k, span<const float> v,
                                         span<float> out) {
    const int h = static_cast<int>(blockIdx.x);
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;
    if (h >= num_heads || tid >= head_dim) return;
    const float scale = rsqrtf(static_cast<float>(head_dim));
    const float q_val = q[static_cast<std::size_t>(h) * head_dim + tid];
    const float* k_h = &k[static_cast<std::size_t>(h) * seq_len * head_dim];
    const float* v_h = &v[static_cast<std::size_t>(h) * seq_len * head_dim];

    __shared__ float ws[4];
    __shared__ float s_score;
    float m = -1e20f;
    float l = 0.0f;
    float acc = 0.0f;
    for (int t = 0; t < seq_len; ++t) {
        const std::size_t off = static_cast<std::size_t>(t) * head_dim + tid;
        float dot = q_val * k_h[off];
#pragma unroll
        for (int sh = 16; sh > 0; sh >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, sh);
        if (lane == 0) ws[warp] = dot;
        __syncthreads();
        if (tid == 0) s_score = (ws[0] + ws[1] + ws[2] + ws[3]) * scale;
        __syncthreads();

        const float s = s_score;
        const float m_new = fmaxf(m, s);
        const float alpha = (m > -1e19f) ? __expf(m - m_new) : 0.0f;
        const float p = __expf(s - m_new);
        acc = fmaf(p, v_h[off], acc * alpha);
        l = l * alpha + p;
        m = m_new;
    }
    out[static_cast<std::size_t>(h) * head_dim + tid] = acc / l;
}

// ---- Task 8 honest unfused multi-kernel Transformer layer baseline ----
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
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;
    if (h >= num_heads || tid >= head_dim) return;
    const float scale = rsqrtf(static_cast<float>(head_dim));
    const float q_val = q[h * head_dim + tid];
    __shared__ float ws[2];
    __shared__ float s_score;
    float m = -1e20f, l = 0.0f, acc = 0.0f;
    for (int t = 0; t < len; ++t) {
        const std::size_t off = (static_cast<std::size_t>(t) * num_heads + h) * head_dim + tid;
        float dot = q_val * k_cache[off];
#pragma unroll
        for (int sh = 16; sh > 0; sh >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, sh);
        if (lane == 0) ws[warp] = dot;
        __syncthreads();
        if (tid == 0) s_score = (ws[0] + ws[1]) * scale;
        __syncthreads();
        const float s = s_score;
        const float m_new = fmaxf(m, s);
        const float alpha = (m > -1e19f) ? __expf(m - m_new) : 0.0f;
        const float p = __expf(s - m_new);
        acc = fmaf(p, v_cache[off], acc * alpha);
        l = l * alpha + p;
        m = m_new;
    }
    (void)max_seq;
    attn_out[h * head_dim + tid] = acc / l;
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
    auto s_buf = cuda::make_device_buffer<float>(
        stream, stream.device(), static_cast<std::size_t>(bh) * seq_len * seq_len, cuda::no_init);
    const auto qk_cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(seq_len / 32, seq_len / 32, bh)));
    cuda::launch(stream, qk_cfg, b_qk_tiled_kernel, seq_len, head_dim, causal, q.data(), k.data(), s_buf.data());

    const auto sm_cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(seq_len, bh)));
    cuda::launch(stream, sm_cfg, b_softmax_rows_kernel, seq_len, causal, s_buf.data());

    const auto pv_cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(head_dim / 32, seq_len / 32, bh)));
    cuda::launch(stream, pv_cfg, b_pv_tiled_kernel, seq_len, head_dim, causal, s_buf.data(), v.data(), o.data());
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
    const std::size_t total_threads = static_cast<std::size_t>(num_heads) * tree_len * 32;
    cuda::launch(stream, cuda::distribute<128>(total_threads), spec_tree_naive_kernel, num_heads, prefix_len,
                 tree_len, head_dim, q_tree, k_prefix, v_prefix, k_tree, v_tree, tree_mask, out_tree);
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
