// Week 51: CPU Matrix Engines — BLIS Microkernels, llama.cpp VNNI, T-MAC LUT & AMX.
#pragma once

#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

namespace w51 {

// Task 1: SIMD micro-panel packers for BLIS (row-major inputs -> contiguous
// zero-padded MR x KC and KC x NR micro-panels).
// pack_a_mr6: packs mc x kc tile of A (stride lda) into ceil(mc/6) strips of 6*kc floats.
// pack_b_nr16: packs kc x nc tile of B (stride ldb) into ceil(nc/16) strips of kc*16 floats.
void pack_a_mr6(const float* A, std::size_t lda, float* Ap, std::size_t mc, std::size_t kc);
void pack_b_nr16(const float* B, std::size_t ldb, float* Bp, std::size_t kc, std::size_t nc);

// AVX-512 14x32 panel packers (used by Task 3).
void pack_a_mr14(const float* A, std::size_t lda, float* Ap, std::size_t mc, std::size_t kc);
void pack_b_nr32(const float* B, std::size_t ldb, float* Bp, std::size_t kc, std::size_t nc);

// Task 2: Hand-written zero-spill AVX2 6x16 FP32 BLIS .S microkernel
// (12 acc + 2 B + 2 A = 16/16 ymm pinned, 4x K-unrolled).
void ukernel_avx2_6x16(std::size_t kc, const float* Ap, const float* Bp,
                       float* C, std::size_t ldc, bool accumulate);

// Task 3: Hand-written zero-spill AVX-512 14x32 FP32 BLIS .S microkernel
// with {1to16} embedded broadcasts (28 acc + 4 B = 32/32 zmm), runtime-gated
// via tira::asm_util::has_avx512f() with clean AVX2 fallback.
void ukernel_avx512_14x32(std::size_t kc, const float* Ap, const float* Bp,
                          float* C, std::size_t ldc, bool accumulate);
bool has_avx512_14x32_symbol() noexcept;

// Task 4: Prefetch-choreographed AVX2 6x16 .S microkernel issuing prefetcht0
// for C and ahead Bp lines, and prefetcht1 for the next micro-panel Ap_next.
void ukernel_avx2_6x16_prefetch(std::size_t kc, const float* Ap, const float* Bp,
                                float* C, std::size_t ldc, bool accumulate,
                                const float* Ap_next);

// Task 5: Full BLIS 5-loop cache-blocked SGEMM (MC=96, KC=256, NC=2048),
// single-threaded and OpenMP multi-threaded, supporting arbitrary M, N, K.
// Computes C = A * B (row-major: A is M x K, B is K x N, C is M x N).
void sgemm_blis_st(std::size_t M, std::size_t N, std::size_t K,
                   const float* A, const float* B, float* C);
void sgemm_blis_mt(std::size_t M, std::size_t N, std::size_t K,
                   const float* A, const float* B, float* C);

// Task 6: llama.cpp-style Q4_0 / Q8_0 quantized GEMV/GEMM with AVX-512 VNNI
// (vpdpbusd, runtime-guarded) + AVX2 (vpmaddubsw) .S kernels.
// Weight block: 32 signed 4-bit weights stored as unsigned nibbles u in [0, 15],
// dequantized value = scale * (u - 8). Low nibbles = 0..15, high nibbles = 16..31.
struct alignas(4) BlockQ4 {
    float scale;
    std::uint8_t qs[16];
};

// Activation block: 32 int8 values with scale and precomputed sum_q = sum(qs[0..31])
// so sum((u_i - 8) * q_i) = sum(u_i * q_i) - 8 * sum_q with zero int16 overflow.
struct alignas(16) BlockQ8 {
    float scale;
    std::int32_t sum_q;
    std::int8_t qs[32];
};

void quantize_q4_row(std::span<const float> src, std::span<BlockQ4> dst);
void quantize_q8_row(std::span<const float> src, std::span<BlockQ8> dst);
float q4_dot(std::span<const BlockQ4> w, std::span<const BlockQ8> x);
// Computes y[m] = dot(W[m, :], x) for m in [0, M), where W has M * nb blocks.
void q4_gemv(std::size_t M, std::size_t nb, const BlockQ4* W, const BlockQ8* x, float* y);
bool has_vnni_q4_symbol() noexcept;

// Task 7: T-MAC 2-bit & 4-bit multiplier-free LUT GEMV using vpshufb 16-entry
// register lookup tables (zero multiply instructions in inner loop!).
// Signed 2-bit weight w in {-2, -1, 0, +1} encoded as w = b0 - 2*b1.
// Packed layout for M rows (multiple of 32) x K cols (multiple of 4):
//   For each 32-row tile and each 4-col group g in [0, K/4):
//     32 bytes where byte r holds low nibble = 4 bits of b0, high nibble = 4 bits of b1.
struct TmacWeights2Bit {
    std::size_t M = 0;
    std::size_t K = 0;
    std::vector<std::uint8_t> packed;  // (M_pad / 32) * (K / 4) * 32 bytes
    std::vector<float> row_scales;     // M per-row float scales
};

TmacWeights2Bit pack_tmac_2bit(std::size_t M, std::size_t K,
                               std::span<const std::int8_t> w_i2,
                               std::span<const float> row_scales);
// Builds 16-byte int8 LUT per group of 4 quantized activations (each in [-31, 31],
// so every 4-term partial sum fits in [-124, 124] with zero int8 overflow).
void build_tmac_lut(std::span<const std::int8_t> x_q, std::span<std::int8_t> lut_out);
// Multiplier-free vpshufb GEMV: y[m] = row_scales[m] * x_scale * sum_k w[m, k] * x_q[k].
void tmac_gemv_2bit(const TmacWeights2Bit& W, std::span<const std::int8_t> x_q,
                    float x_scale, std::span<float> y);

// 4-bit signed weight w in [-8, +7] decomposed into two 2-bit planes:
//   w = (b0 - 2*b1) + 4*(b2 - 2*b3)  (Wait: exact 2's complement: b0 + 2*b1 + 4*b2 - 8*b3
//   = (b0 - 2*b1) + 4*(b1 + b2 - 2*b3), or simpler: unsigned nibble u in [0..15] with
//   two 2-bit unsigned slices or two signed slices!). Here we decompose w in [-8..+7] as
//   w_lo in {-2,-1,0,+1} and w_hi in {-2,-1,0,+1} with w = w_lo + 4*w_hi (covering [-10..+5]
//   or shifted: w = (b0 + 2*b1) + 4*(b2 - 2*b3) using the exact same bit-plane engine!).
void tmac_gemv_4bit(std::size_t M, std::size_t K,
                    std::span<const std::int8_t> w_i4,
                    std::span<const float> row_scales,
                    std::span<const std::int8_t> x_q,
                    float x_scale,
                    std::span<float> y);

// Task 8: Fused GEMM epilogue (bias + SiLU + RMSNorm row scaling directly inside
// AVX2 registers before store-back, avoiding an extra full-matrix DRAM round-trip).
// Computes: C[i, j] = silu((A*B)[i, j] + bias[j]) * rms_scale[i]
void gemm_bias_silu_rmsnorm(std::size_t M, std::size_t N, std::size_t K,
                            const float* A, const float* B,
                            const float* bias, const float* rms_scale,
                            float* C);

namespace baseline {
void pack_a_mr6(const float* A, std::size_t lda, float* Ap, std::size_t mc, std::size_t kc);
void pack_b_nr16(const float* B, std::size_t ldb, float* Bp, std::size_t kc, std::size_t nc);
void ukernel_6x16(std::size_t kc, const float* Ap, const float* Bp,
                  float* C, std::size_t ldc, bool accumulate);
void ukernel_14x32(std::size_t kc, const float* Ap, const float* Bp,
                   float* C, std::size_t ldc, bool accumulate);
void sgemm_naive(std::size_t M, std::size_t N, std::size_t K,
                 const float* A, const float* B, float* C);
void q4_gemv(std::size_t M, std::size_t nb, const BlockQ4* W, const BlockQ8* x, float* y);
void tmac_gemv_2bit(std::size_t M, std::size_t K,
                    std::span<const std::int8_t> w_i2,
                    std::span<const float> row_scales,
                    std::span<const std::int8_t> x_q,
                    float x_scale,
                    std::span<float> y);
void gemm_bias_silu_rmsnorm(std::size_t M, std::size_t N, std::size_t K,
                            const float* A, const float* B,
                            const float* bias, const float* rms_scale,
                            float* C);
}  // namespace baseline

}  // namespace w51
