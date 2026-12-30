// Task 8: Fused GEMM epilogue (bias + SiLU + RMSNorm scaling) executed inside
// AVX2 registers immediately after the final KC slice before writing C to DRAM,
// eliminating an entire full-matrix read+write DRAM pass and scalar exp() calls.
#include <immintrin.h>

#include <algorithm>
#include <cstddef>
#include <cstring>
#include <vector>

#include "tasks.hpp"

namespace w51 {

namespace {
constexpr std::size_t kMR = 6;
constexpr std::size_t kNR = 16;
constexpr std::size_t kMC = 96;
constexpr std::size_t kKC = 256;
constexpr std::size_t kNC = 2048;

inline std::size_t round_up(std::size_t x, std::size_t align) noexcept {
    return (x + align - 1) / align * align;
}

// Fast AVX2 degree-5 Cody-Waite polynomial exp(z) accurate to < 2e-6 rel error.
inline __m256 fast_exp_avx2(__m256 z) noexcept {
    const __m256 lo = _mm256_set1_ps(-80.0f);
    const __m256 hi = _mm256_set1_ps(80.0f);
    z = _mm256_max_ps(_mm256_min_ps(z, hi), lo);

    const __m256 log2e = _mm256_set1_ps(1.44269504088896341f);
    const __m256 ln2_hi = _mm256_set1_ps(0.693359375f);
    const __m256 ln2_lo = _mm256_set1_ps(-2.12194440e-4f);

    const __m256 n = _mm256_round_ps(_mm256_mul_ps(z, log2e),
                                     _MM_FROUND_TO_NEAREST_INT | _MM_FROUND_NO_EXC);
    __m256 r = _mm256_fnmadd_ps(n, ln2_hi, z);
    r = _mm256_fnmadd_ps(n, ln2_lo, r);

    // Degree-5 Horner polynomial for exp(r), |r| <= ln(2)/2
    __m256 p = _mm256_set1_ps(1.0f / 120.0f);
    p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(1.0f / 24.0f));
    p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(1.0f / 6.0f));
    p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(0.5f));
    p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(1.0f));
    p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(1.0f));

    // Reconstruct 2^n via IEEE-754 exponent shift
    const __m256i exp_bits = _mm256_slli_epi32(_mm256_add_epi32(_mm256_cvtps_epi32(n),
                                                                _mm256_set1_epi32(127)),
                                               23);
    return _mm256_mul_ps(p, _mm256_castsi256_ps(exp_bits));
}

// Applies C_out = silu(tile + bias) * rms_scale in AVX2 registers on a 6x16 L1 tile.
inline void fused_epilogue_6x16(const float* __restrict tile,
                                const float* __restrict bias,
                                const float* __restrict rms_scale,
                                float* __restrict C, std::size_t ldc,
                                std::size_t mr, std::size_t nr) noexcept {
    const __m256 one = _mm256_set1_ps(1.0f);
    const __m256 two = _mm256_set1_ps(2.0f);
    const __m256 zero = _mm256_setzero_ps();

    alignas(32) float bias_pad[16] = {};
    if (nr == 16) {
        const __m256 b0 = _mm256_loadu_ps(bias);
        const __m256 b1 = _mm256_loadu_ps(bias + 8);
        for (std::size_t r = 0; r < mr; ++r) {
            const __m256 rs = _mm256_set1_ps(rms_scale[r]);
            const __m256 x0 = _mm256_add_ps(_mm256_load_ps(tile + r * 16 + 0), b0);
            const __m256 x1 = _mm256_add_ps(_mm256_load_ps(tile + r * 16 + 8), b1);

            const __m256 d0 = _mm256_add_ps(one, fast_exp_avx2(_mm256_sub_ps(zero, x0)));
            const __m256 d1 = _mm256_add_ps(one, fast_exp_avx2(_mm256_sub_ps(zero, x1)));

            // 1 Newton-Raphson refinement on rcp gives ~23-bit FP32 accuracy without vdivps.
            __m256 inv0 = _mm256_rcp_ps(d0);
            inv0 = _mm256_mul_ps(inv0, _mm256_fnmadd_ps(d0, inv0, two));
            __m256 inv1 = _mm256_rcp_ps(d1);
            inv1 = _mm256_mul_ps(inv1, _mm256_fnmadd_ps(d1, inv1, two));

            _mm256_storeu_ps(C + r * ldc + 0, _mm256_mul_ps(_mm256_mul_ps(x0, inv0), rs));
            _mm256_storeu_ps(C + r * ldc + 8, _mm256_mul_ps(_mm256_mul_ps(x1, inv1), rs));
        }
    } else {
        std::memcpy(bias_pad, bias, nr * sizeof(float));
        const __m256 b0 = _mm256_load_ps(bias_pad);
        const __m256 b1 = _mm256_load_ps(bias_pad + 8);
        alignas(32) float row_out[16];
        for (std::size_t r = 0; r < mr; ++r) {
            const __m256 rs = _mm256_set1_ps(rms_scale[r]);
            const __m256 x0 = _mm256_add_ps(_mm256_load_ps(tile + r * 16 + 0), b0);
            const __m256 x1 = _mm256_add_ps(_mm256_load_ps(tile + r * 16 + 8), b1);
            const __m256 d0 = _mm256_add_ps(one, fast_exp_avx2(_mm256_sub_ps(zero, x0)));
            const __m256 d1 = _mm256_add_ps(one, fast_exp_avx2(_mm256_sub_ps(zero, x1)));
            __m256 inv0 = _mm256_rcp_ps(d0);
            inv0 = _mm256_mul_ps(inv0, _mm256_fnmadd_ps(d0, inv0, two));
            __m256 inv1 = _mm256_rcp_ps(d1);
            inv1 = _mm256_mul_ps(inv1, _mm256_fnmadd_ps(d1, inv1, two));
            _mm256_store_ps(row_out + 0, _mm256_mul_ps(_mm256_mul_ps(x0, inv0), rs));
            _mm256_store_ps(row_out + 8, _mm256_mul_ps(_mm256_mul_ps(x1, inv1), rs));
            std::memcpy(C + r * ldc, row_out, nr * sizeof(float));
        }
    }
}
}  // namespace

void gemm_bias_silu_rmsnorm(std::size_t M, std::size_t N, std::size_t K,
                            const float* A, const float* B,
                            const float* bias, const float* rms_scale,
                            float* C) {
    if (M == 0 || N == 0) return;

    alignas(32) float tile[kMR * kNR] = {};
    if (K == 0) {
        for (std::size_t i = 0; i < M; i += kMR) {
            const std::size_t mr = std::min(kMR, M - i);
            for (std::size_t j = 0; j < N; j += kNR) {
                const std::size_t nr = std::min(kNR, N - j);
                fused_epilogue_6x16(tile, bias + j, rms_scale + i, C + i * N + j, N, mr, nr);
            }
        }
        return;
    }

    const std::size_t max_nc = round_up(std::min(N, kNC), kNR);
    const std::size_t max_mc = round_up(std::min(M, kMC), kMR);
    const std::size_t max_kc = std::min(K, kKC);

    std::vector<float> Bp(max_kc * max_nc);
    std::vector<float> Ap(max_mc * max_kc);

    for (std::size_t jc = 0; jc < N; jc += kNC) {
        const std::size_t nc = std::min(kNC, N - jc);
        for (std::size_t pc = 0; pc < K; pc += kKC) {
            const std::size_t kc = std::min(kKC, K - pc);
            const bool acc = (pc > 0);
            const bool is_last_k = (pc + kc >= K);
            pack_b_nr16(B + pc * N + jc, N, Bp.data(), kc, nc);

            for (std::size_t ic = 0; ic < M; ic += kMC) {
                const std::size_t mc = std::min(kMC, M - ic);
                pack_a_mr6(A + ic * K + pc, K, Ap.data(), mc, kc);

                for (std::size_t jr = 0; jr < nc; jr += kNR) {
                    const std::size_t nr = std::min(kNR, nc - jr);
                    const float* bp_strip = Bp.data() + (jr / kNR) * (kc * kNR);

                    for (std::size_t ir = 0; ir < mc; ir += kMR) {
                        const std::size_t mr = std::min(kMR, mc - ir);
                        const float* ap_strip = Ap.data() + (ir / kMR) * (kMR * kc);
                        const float* ap_next = (ir + kMR < mc) ? (ap_strip + kMR * kc) : nullptr;
                        float* c_dst = C + (ic + ir) * N + (jc + jr);

                        if (is_last_k) {
                            if (acc) {
                                for (std::size_t r = 0; r < mr; ++r) {
                                    std::memcpy(tile + r * kNR, c_dst + r * N, nr * sizeof(float));
                                }
                            }
                            // Run microkernel into L1-resident 384B scratch tile, then
                            // fuse bias + SiLU + RMSNorm in AVX2 registers before writing DRAM once!
                            ukernel_avx2_6x16_prefetch(kc, ap_strip, bp_strip, tile, kNR, acc, ap_next);
                            fused_epilogue_6x16(tile, bias + jc + jr, rms_scale + ic + ir,
                                                c_dst, N, mr, nr);
                        } else if (mr == kMR && nr == kNR) {
                            ukernel_avx2_6x16_prefetch(kc, ap_strip, bp_strip, c_dst, N, acc, ap_next);
                        } else {
                            if (acc) {
                                for (std::size_t r = 0; r < mr; ++r) {
                                    std::memcpy(tile + r * kNR, c_dst + r * N, nr * sizeof(float));
                                }
                            }
                            ukernel_avx2_6x16_prefetch(kc, ap_strip, bp_strip, tile, kNR, acc, ap_next);
                            for (std::size_t r = 0; r < mr; ++r) {
                                std::memcpy(c_dst + r * N, tile + r * kNR, nr * sizeof(float));
                            }
                        }
                    }
                }
            }
        }
    }
}

}  // namespace w51
