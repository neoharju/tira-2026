// Week 51 baselines: clean, idiomatic C++ compiled at full -O3 -march=x86-64-v3.
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

#include "tasks.hpp"

namespace w51::baseline {

void pack_a_mr6(const float* A, std::size_t lda, float* Ap, std::size_t mc, std::size_t kc) {
    for (std::size_t i = 0; i < mc; i += 6) {
        const std::size_t mr = std::min<std::size_t>(6, mc - i);
        float* dst = Ap + (i / 6) * (6 * kc);
        for (std::size_t k = 0; k < kc; ++k) {
            for (std::size_t r = 0; r < mr; ++r) dst[k * 6 + r] = A[(i + r) * lda + k];
            for (std::size_t r = mr; r < 6; ++r) dst[k * 6 + r] = 0.0f;
        }
    }
}

void pack_b_nr16(const float* B, std::size_t ldb, float* Bp, std::size_t kc, std::size_t nc) {
    for (std::size_t j = 0; j < nc; j += 16) {
        const std::size_t nr = std::min<std::size_t>(16, nc - j);
        float* dst = Bp + (j / 16) * (kc * 16);
        for (std::size_t k = 0; k < kc; ++k) {
            for (std::size_t c = 0; c < nr; ++c) dst[k * 16 + c] = B[k * ldb + j + c];
            for (std::size_t c = nr; c < 16; ++c) dst[k * 16 + c] = 0.0f;
        }
    }
}

// Idiomatic __restrict C++ microkernels: even with __restrict, GCC 16 cannot
// register-promote C[i * ldc + j] across i because runtime `ldc` could alias rows,
// forcing 12 vector RMW stores to C on every K-step.
void ukernel_6x16(std::size_t kc, const float* __restrict Ap, const float* __restrict Bp,
                  float* __restrict C, std::size_t ldc, bool accumulate) {
    if (!accumulate) {
        for (std::size_t i = 0; i < 6; ++i)
            for (std::size_t j = 0; j < 16; ++j) C[i * ldc + j] = 0.0f;
    }
    for (std::size_t k = 0; k < kc; ++k) {
        const float* a = Ap + k * 6;
        const float* b = Bp + k * 16;
        for (std::size_t i = 0; i < 6; ++i)
            for (std::size_t j = 0; j < 16; ++j) C[i * ldc + j] += a[i] * b[j];
    }
}

void ukernel_14x32(std::size_t kc, const float* __restrict Ap, const float* __restrict Bp,
                   float* __restrict C, std::size_t ldc, bool accumulate) {
    if (!accumulate) {
        for (std::size_t i = 0; i < 14; ++i)
            for (std::size_t j = 0; j < 32; ++j) C[i * ldc + j] = 0.0f;
    }
    for (std::size_t k = 0; k < kc; ++k) {
        const float* a = Ap + k * 14;
        const float* b = Bp + k * 32;
        for (std::size_t i = 0; i < 14; ++i)
            for (std::size_t j = 0; j < 32; ++j) C[i * ldc + j] += a[i] * b[j];
    }
}

// Cache-friendly i-k-j row-major SGEMM baseline (already much better than i-j-k,
// representing what well-written portable C++ reaches under GCC 16 -O3).
void sgemm_naive(std::size_t M, std::size_t N, std::size_t K,
                 const float* __restrict A, const float* __restrict B, float* __restrict C) {
    std::fill_n(C, M * N, 0.0f);
    for (std::size_t i = 0; i < M; ++i) {
        float* ci = C + i * N;
        for (std::size_t k = 0; k < K; ++k) {
            const float aik = A[i * K + k];
            const float* bk = B + k * N;
            for (std::size_t j = 0; j < N; ++j) {
                ci[j] += aik * bk[j];
            }
        }
    }
}

void q4_gemv(std::size_t M, std::size_t nb, const BlockQ4* W, const BlockQ8* x, float* y) {
    for (std::size_t m = 0; m < M; ++m) {
        const BlockQ4* row = W + m * nb;
        float sum = 0.0f;
        for (std::size_t b = 0; b < nb; ++b) {
            std::int32_t isum = 0;
            for (int i = 0; i < 16; ++i) {
                const int w_lo = static_cast<int>(row[b].qs[i] & 0x0Fu) - 8;
                const int w_hi = static_cast<int>(row[b].qs[i] >> 4) - 8;
                isum += w_lo * static_cast<int>(x[b].qs[i]);
                isum += w_hi * static_cast<int>(x[b].qs[i + 16]);
            }
            sum += row[b].scale * x[b].scale * static_cast<float>(isum);
        }
        y[m] = sum;
    }
}

// Honest idiomatic int8*int8 -> int32 GEMV baseline: GCC 16 -O3 auto-vectorizes
// this cleanly with AVX2 vpmovsxbw + vpmaddwd + vpaddd (no float-order handicap!).
void tmac_gemv_2bit(std::size_t M, std::size_t K,
                    std::span<const std::int8_t> w_i2,
                    std::span<const float> row_scales,
                    std::span<const std::int8_t> x_q,
                    float x_scale,
                    std::span<float> y) {
    const std::int8_t* __restrict xp = x_q.data();
    for (std::size_t m = 0; m < M; ++m) {
        const std::int8_t* __restrict row = w_i2.data() + m * K;
        std::int32_t acc = 0;
        for (std::size_t k = 0; k < K; ++k) {
            acc += static_cast<std::int32_t>(row[k]) * static_cast<std::int32_t>(xp[k]);
        }
        y[m] = static_cast<float>(acc) * row_scales[m] * x_scale;
    }
}

// Unfused baseline: runs BLIS SGEMM to memory, then makes a full separate pass
// reading C from DRAM, adding bias, applying SiLU and RMSNorm scaling, and
// writing C back to DRAM.
void gemm_bias_silu_rmsnorm(std::size_t M, std::size_t N, std::size_t K,
                            const float* A, const float* B,
                            const float* bias, const float* rms_scale,
                            float* C) {
    sgemm_blis_st(M, N, K, A, B, C);
    for (std::size_t i = 0; i < M; ++i) {
        const float rs = rms_scale[i];
        float* row = C + i * N;
        for (std::size_t j = 0; j < N; ++j) {
            const float x = row[j] + bias[j];
            const float silu = x / (1.0f + std::exp(-x));
            row[j] = silu * rs;
        }
    }
}

}  // namespace w51::baseline
