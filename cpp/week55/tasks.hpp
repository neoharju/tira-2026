// Week 55: CUTLASS-Grade PTX Tensor Core Engines (mma.sync, ldmatrix, XOR swizzle, cp.async,
// Ada FP8, Marlin W4A16, Contiguous MoE Grouped GEMM, and Stream-K + SwiGLU epilogue).
#pragma once
#include <cuda_fp16.h>

#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>

namespace w55 {

using cuda::std::span;

// GEMM dimensions C(m, n) = A(m, k) * B(k, n), all stored row-major unless noted otherwise.
struct Shape {
    int m, n, k;
};

// Task 1: Raw PTX mma.sync.aligned.m16n8k16 (sm_80+) / 2x m16n8k8 (sm_75) microkernel (zero WMMA headers).
// m is a multiple of 16, n is a multiple of 8, k is a multiple of 16.
void gemm_mma_sync(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                   span<float> c);

// Task 2: ldmatrix.sync.aligned.m8n8.x4 (+ .trans) shared-memory tiled GEMM.
// m, n are multiples of 128, k is a multiple of 16.
void gemm_ldmatrix(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                   span<float> c);

// Task 3: 0-bank-conflict XOR-swizzled shared-memory layout.
// Pure swizzle index map (16-byte = 8-half chunk index within a row of `row_chunks` chunks).
__host__ __device__ constexpr int xor_swizzle_chunk(int row, int chunk, int row_chunks) {
    const int shift = (row_chunks == 2) ? 2 : (row_chunks == 4) ? 1 : 0;
    const int mask = (row_chunks >= 8) ? 7 : (row_chunks - 1);
    return chunk ^ ((row >> shift) & mask);
}
// Shared-memory tile transpose + conflict-free XOR-swizzled GEMM.
// m, n are multiples of 128, k is a multiple of 32.
void gemm_xor_swizzle(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                      span<float> c);

// Task 4: 3-stage cp.async.cg.shared.global pipelined GEMM + register double-buffering + L2 CTA swizzling.
// m, n are multiples of 128, k is a multiple of 32.
void gemm_cp_async(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                   span<float> c);

// Task 5: Native Ada FP8 (sm_89 mma.sync.m16n8k32.e4m3) / Ampere-Turing dequant+MMA block-scaled GEMM.
// a_fp8 is (m, k) row-major E4M3FN bytes; scale_a is (m, k/32) float.
// b_fp8 is (n, k) row-major E4M3FN bytes (i.e. B^T); scale_b is (n, k/32) float.
// C[i,j] = sum_{blk} (scale_a[i,blk] * scale_b[j,blk]) * dot(a_fp8[i, blk], b_fp8[j, blk]).
// m, n are multiples of 64, k is a multiple of 32.
struct Fp8Blocks {
    span<const std::uint8_t> values;
    span<const float> scales;
};
void gemm_fp8_block_scaled(cuda::stream_ref stream, Shape shape, Fp8Blocks a, Fp8Blocks b, span<float> c);

// Task 6: Fused W4A16 Marlin-style GEMM (in-register prmt/lop3/sub.f16x2 dequant directly into mma.sync).
// a is (m, k) row-major half; b_q4 is (n, k/8) row-major uint32_t (8 nibbles q in [0..15] -> q - 8);
// scales is (n, k/128) row-major half (group_size = 128); c is (m, n) row-major float.
// m is a multiple of 16, n is a multiple of 64, k is a multiple of 128.
void gemm_marlin_w4a16(cuda::stream_ref stream, Shape shape, span<const half> a,
                       span<const std::uint32_t> b_q4, span<const half> scales, span<float> c);

// Task 7: Contiguous MoE Grouped GEMM along M (DeepGEMM layout, single kernel launch for 8-64 experts).
// a is (total_m, k) row-major half; b is (num_experts * k * n) stacked row-major (k, n) expert weights;
// offsets has length (num_experts + 1) with offsets[0] == 0, offsets[num_experts] == total_m,
// and each expert slice (offsets[e+1] - offsets[e]) is a multiple of 16 (may be 0).
// n is a multiple of 64, k is a multiple of 32.
void moe_grouped_gemm(cuda::stream_ref stream, int num_experts, int total_m, int n, int k,
                      span<const half> a, span<const half> b, span<const int> offsets, span<float> c);

// Task 8: Stream-K GEMM + fused bias/SwiGLU epilogue:
// C = SiLU(A * B_gate + bias_gate) * (A * B_up + bias_up).
// m, n are multiples of 64, k is a multiple of 32.
void gemm_streamk_swiglu(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b_gate,
                         span<const half> b_up, span<const float> bias_gate, span<const float> bias_up,
                         span<float> c);

namespace baseline {

void gemm_naive(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);
void gemm_unswizzled_smem(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                          span<float> c);
void gemm_fp8_naive(cuda::stream_ref stream, Shape shape, Fp8Blocks a, Fp8Blocks b, span<float> c);
void gemm_w4a16_naive(cuda::stream_ref stream, Shape shape, span<const half> a,
                      span<const std::uint32_t> b_q4, span<const half> scales, span<float> c);
void moe_per_expert_launches(cuda::stream_ref stream, int num_experts, int total_m, int n, int k,
                             span<const half> a, span<const half> b, span<const int> offsets, span<float> c);
void gemm_dp_swiglu_unfused(cuda::stream_ref stream, Shape shape, span<const half> a,
                            span<const half> b_gate, span<const half> b_up, span<const float> bias_gate,
                            span<const float> bias_up, span<float> c);

}  // namespace baseline

}  // namespace w55
