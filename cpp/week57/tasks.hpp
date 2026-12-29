// Week 57: Frontier LLM & Ultra-Low-Latency GPU Kernels — FlashAttention-4, FlashMLA,
// Speculative Tree Verification, Mirage MPK Persistent Mega-Kernels & Part VII Capstone.
#pragma once
#include <cuda_fp16.h>

#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>

namespace w57 {

using cuda::std::span;

// Task 1: Fused Residual Add + RMSNorm + Interleaved RoPE + Symmetric INT8 KV-Cache Quantizer.
// Single HBM read pass. d must be a multiple of 64 (<= 2048).
// cos_table, sin_table have shape [rows, d/2]; residual_out = x + residual;
// q_out = RoPE(RMSNorm(residual_out, gamma)); kv_int8 = quantize_i8(q_out) with per-row scale kv_scales.
void fused_norm_rope_kv(cuda::stream_ref stream, int rows, int d, float eps,
                        span<const float> x, span<const float> residual, span<const float> gamma,
                        span<const float> cos_table, span<const float> sin_table,
                        span<float> residual_out, span<float> q_out,
                        span<std::int8_t> kv_int8, span<float> kv_scales);

// Task 2: FlashAttention forward pass in PTX (mma.sync.aligned.m16n8k8 + ldmatrix + in-register
// online softmax using ex2.approx.ftz.f32, causal masking, zero O(N^2) HBM materialization).
// Q, K, V have shape [bh, seq_len, head_dim] with head_dim == 64 and seq_len a multiple of 64.
void flash_attn_fwd(cuda::stream_ref stream, int bh, int seq_len, int head_dim, bool causal,
                    span<const half> q, span<const half> k, span<const half> v, span<float> o);

// Task 3: FlashAttention-4 optimizations — FMA degree-3 minimax polynomial exp2 (zero SFU ex2!)
// + conditional online softmax rescaling (skipping O rescale when tile max stays within threshold).
// Paired with task3_b300_fa4.cu (Blackwell sm_100a TMEM + polynomial exp2 fatbin).
void eval_fa4_poly_exp2(cuda::stream_ref stream, span<const float> x, span<float> out);
void flash_attn_fa4(cuda::stream_ref stream, int bh, int seq_len, int head_dim, bool causal,
                    span<const half> q, span<const half> k, span<const half> v, span<float> o);

// Task 4: FlashMLA paged latent KV-cache decode (block_size = 64, Split-KV across SMs,
// absorbed latent projection q_h . [c_t^{KV}; k_t^R] -> weighted sum of c_t^{KV}, LSE combine).
// kv_cache: [num_blocks, 64, d_latent + d_rope]; block_table: [batch, max_blocks];
// q: [batch, num_heads, d_latent + d_rope]; out: [batch, num_heads, d_latent].
struct MlaConfig {
    int batch;
    int num_heads;
    int d_latent;      // multiple of 32 (e.g. 64 or 128)
    int d_rope;        // multiple of 32 (e.g. 32)
    int max_blocks;    // columns in block_table
    int num_splits;    // Split-KV partitions across SMs (e.g. 4 or 8)
};

void flash_mla_decode(cuda::stream_ref stream, MlaConfig cfg,
                      span<const float> q, span<const float> kv_cache,
                      span<const int> block_table, span<const int> seq_lens,
                      span<float> partial_o, span<float> partial_lse, span<float> out);

// Task 5: Speculative decoding tree-attention verification kernel.
// Verifies tree_len (<= 64) draft tokens in a single parallel pass against prefix_len cached
// KV tokens plus the draft tree described by ancestor bitmasks tree_mask[i] (bit j set iff
// draft node j is an ancestor of node i, including i itself). head_dim == 64.
void spec_tree_verify(cuda::stream_ref stream, int num_heads, int prefix_len, int tree_len, int head_dim,
                      span<const float> q_tree, span<const float> k_prefix, span<const float> v_prefix,
                      span<const float> k_tree, span<const float> v_tree,
                      span<const std::uint64_t> tree_mask, span<float> out_tree);

// Task 6: Mirage MPK-style persistent mega-kernel polling pinned host command slot via
// PTX ld.acquire.sys + nanosleep.u32, executing RMSNorm -> Gate/Up Linear -> SwiGLU across
// resident SMs coordinated by PTX atom.release.gpu / ld.acquire.gpu event counters.
struct MpkRequest {
    const float* x;        // [d]
    const float* gamma;    // [d]
    const float* w_gate;   // [ffn_dim, d]
    const float* w_up;     // [ffn_dim, d]
    float* norm_scratch;   // [d]
    float* gate_scratch;   // [ffn_dim]
    float* up_scratch;     // [ffn_dim]
    float* out;            // [ffn_dim]
    int d;
    int ffn_dim;
    float eps;
};

// Runs a batch of sequential B=1 requests through one resident persistent megakernel launch.
// Deterministic shutdown token guarantees clean exit under compute-sanitizer.
void mpk_run_requests(cuda::stream_ref stream, const MpkRequest* requests, int num_requests);

// Task 7: SASS stall surgery — vectorized ld.global.nc.v4.f32 + 2-stage register prefetch +
// warp-shuffle attention decode eliminating long-scoreboard and MIO stalls vs naive baseline.
// q: [num_heads, head_dim]; k, v: [num_heads, seq_len, head_dim]; out: [num_heads, head_dim].
// head_dim == 128.
void decode_attn_stall_free(cuda::stream_ref stream, int num_heads, int seq_len, int head_dim,
                            span<const float> q, span<const float> k, span<const float> v, span<float> out);

// Task 8: Part VII Capstone — Fused single-layer Transformer decode mega-kernel:
// RMSNorm -> INT8 block-quantized QKV -> RoPE + KV-cache append -> Multi-Head FA4 Attention ->
// O-proj + Residual -> RMSNorm -> Gate/Up + SwiGLU + Down-proj + Residual, in ONE persistent launch.
struct TransformerLayerWeights {
    span<const float> gamma_attn;   // [d]
    span<const std::int8_t> w_qkv;  // [3*d, d] row-major INT8
    span<const float> s_qkv;        // [3*d] per-row dequantization scales
    span<const float> w_o;          // [d, d]
    span<const float> gamma_ffn;    // [d]
    span<const float> w_gate;       // [ffn_dim, d]
    span<const float> w_up;         // [ffn_dim, d]
    span<const float> w_down;       // [d, ffn_dim]
    span<const float> cos_pos;      // [head_dim / 2] for current position
    span<const float> sin_pos;      // [head_dim / 2] for current position
};

struct TransformerLayerScratch {
    span<float> h_norm;    // [d]
    span<float> q_buf;     // [d]
    span<float> attn_out;  // [d]
    span<float> x1;        // [d]
    span<float> h2;        // [d]
    span<float> ffn_mid;   // [ffn_dim]
    span<int> barriers;    // [8] zero-initialized GPU atomic event counters
};

struct TransformerConfig {
    int d;          // hidden dim = num_heads * head_dim (e.g. 256)
    int num_heads;  // e.g. 4
    int head_dim;   // e.g. 64
    int ffn_dim;    // e.g. 512
    int max_seq;    // KV cache capacity
    int pos;        // current decode position (0 <= pos < max_seq)
    float eps;
};

void capstone_transformer_decode(cuda::stream_ref stream, TransformerConfig cfg,
                                 span<const float> x_in, const TransformerLayerWeights& w,
                                 span<float> k_cache, span<float> v_cache,
                                 TransformerLayerScratch scratch, span<float> x_out);

namespace baseline {

void unfused_norm_rope_kv(cuda::stream_ref stream, int rows, int d, float eps,
                          span<const float> x, span<const float> residual, span<const float> gamma,
                          span<const float> cos_table, span<const float> sin_table,
                          span<float> residual_out, span<float> q_out,
                          span<std::int8_t> kv_int8, span<float> kv_scales);

void naive_attn_fwd(cuda::stream_ref stream, int bh, int seq_len, int head_dim, bool causal,
                    span<const half> q, span<const half> k, span<const half> v, span<float> o);

void flash_mla_unsplit(cuda::stream_ref stream, MlaConfig cfg,
                       span<const float> q, span<const float> kv_cache,
                       span<const int> block_table, span<const int> seq_lens, span<float> out);

void spec_tree_naive(cuda::stream_ref stream, int num_heads, int prefix_len, int tree_len, int head_dim,
                     span<const float> q_tree, span<const float> k_prefix, span<const float> v_prefix,
                     span<const float> k_tree, span<const float> v_tree,
                     span<const std::uint64_t> tree_mask, span<float> out_tree);

void mpk_multi_kernel(cuda::stream_ref stream, const MpkRequest* requests, int num_requests);

void naive_decode_attn(cuda::stream_ref stream, int num_heads, int seq_len, int head_dim,
                       span<const float> q, span<const float> k, span<const float> v, span<float> out);

void unfused_transformer_decode(cuda::stream_ref stream, TransformerConfig cfg,
                                span<const float> x_in, const TransformerLayerWeights& w,
                                span<float> k_cache, span<float> v_cache,
                                TransformerLayerScratch scratch, span<float> x_out);

}  // namespace baseline

}  // namespace w57
