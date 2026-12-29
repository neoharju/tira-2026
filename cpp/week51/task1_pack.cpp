// Task 1: AVX2 SIMD micro-panel packers for BLIS (pack_a_mr6, pack_b_nr16,
// plus pack_a_mr14, pack_b_nr32 for AVX-512 14x32 microkernels).
#include <immintrin.h>

#include <algorithm>
#include <cstddef>
#include <cstring>

#include "tasks.hpp"

namespace w51 {

// Packs an mc x kc row-major submatrix of A into strips of MR=6 rows.
// For full 6x8 tiles, uses an in-register AVX2 6x8 transpose (8 contiguous
// vector loads from A -> 8 sequential 6-float stores into Ap), avoiding the
// 6-way strided scalar read bottleneck.
void pack_a_mr6(const float* __restrict A, std::size_t lda, float* __restrict Ap,
                std::size_t mc, std::size_t kc) {
    std::size_t i = 0;
    for (; i + 6 <= mc; i += 6) {
        const float* a0 = A + (i + 0) * lda;
        const float* a1 = A + (i + 1) * lda;
        const float* a2 = A + (i + 2) * lda;
        const float* a3 = A + (i + 3) * lda;
        const float* a4 = A + (i + 4) * lda;
        const float* a5 = A + (i + 5) * lda;
        float* dst = Ap + (i / 6) * (6 * kc);

        std::size_t k = 0;
        for (; k + 8 <= kc; k += 8) {
            const __m256 r0 = _mm256_loadu_ps(a0 + k);
            const __m256 r1 = _mm256_loadu_ps(a1 + k);
            const __m256 r2 = _mm256_loadu_ps(a2 + k);
            const __m256 r3 = _mm256_loadu_ps(a3 + k);
            const __m256 r4 = _mm256_loadu_ps(a4 + k);
            const __m256 r5 = _mm256_loadu_ps(a5 + k);
            const __m256 z = _mm256_setzero_ps();

            // 4x4 transpose within each 128-bit lane for rows 0..3
            const __m256 t0 = _mm256_unpacklo_ps(r0, r1);
            const __m256 t1 = _mm256_unpackhi_ps(r0, r1);
            const __m256 t2 = _mm256_unpacklo_ps(r2, r3);
            const __m256 t3 = _mm256_unpackhi_ps(r2, r3);
            const __m256 q0 = _mm256_shuffle_ps(t0, t2, 0x44);  // col 0 | col 4 (rows 0..3)
            const __m256 q1 = _mm256_shuffle_ps(t0, t2, 0xEE);  // col 1 | col 5 (rows 0..3)
            const __m256 q2 = _mm256_shuffle_ps(t1, t3, 0x44);  // col 2 | col 6 (rows 0..3)
            const __m256 q3 = _mm256_shuffle_ps(t1, t3, 0xEE);  // col 3 | col 7 (rows 0..3)

            // Rows 4..5 paired with zeros -> extract 2 floats per column
            const __m256 t4 = _mm256_unpacklo_ps(r4, r5);
            const __m256 t5 = _mm256_unpackhi_ps(r4, r5);
            const __m256 q4 = _mm256_shuffle_ps(t4, z, 0x44);   // col 0 | col 4 (rows 4..5)
            const __m256 q5 = _mm256_shuffle_ps(t4, z, 0xEE);   // col 1 | col 5 (rows 4..5)
            const __m256 q6 = _mm256_shuffle_ps(t5, z, 0x44);   // col 2 | col 6 (rows 4..5)
            const __m256 q7 = _mm256_shuffle_ps(t5, z, 0xEE);   // col 3 | col 7 (rows 4..5)

            // Pack each pair of 6-float columns into 3 contiguous 128-bit vectors
            // (12 full 128-bit stores instead of 16 split 128b/64b stores!).
            auto store_pair = [](float* out, __m128 a03, __m128 a45, __m128 b03, __m128 b45) {
                const __m128 mid = _mm_movelh_ps(a45, b03);               // [a4, a5, b0, b1]
                const __m128 tail = _mm_shuffle_ps(b03, b45, 0x4E);       // [b2, b3, b4, b5]
                _mm_storeu_ps(out + 0, a03);
                _mm_storeu_ps(out + 4, mid);
                _mm_storeu_ps(out + 8, tail);
            };

            store_pair(dst + 0,  _mm256_castps256_ps128(q0), _mm256_castps256_ps128(q4),
                                 _mm256_castps256_ps128(q1), _mm256_castps256_ps128(q5));
            store_pair(dst + 12, _mm256_castps256_ps128(q2), _mm256_castps256_ps128(q6),
                                 _mm256_castps256_ps128(q3), _mm256_castps256_ps128(q7));
            store_pair(dst + 24, _mm256_extractf128_ps(q0, 1), _mm256_extractf128_ps(q4, 1),
                                 _mm256_extractf128_ps(q1, 1), _mm256_extractf128_ps(q5, 1));
            store_pair(dst + 36, _mm256_extractf128_ps(q2, 1), _mm256_extractf128_ps(q6, 1),
                                 _mm256_extractf128_ps(q3, 1), _mm256_extractf128_ps(q7, 1));

            dst += 48;
        }
        for (; k < kc; ++k) {
            dst[0] = a0[k];
            dst[1] = a1[k];
            dst[2] = a2[k];
            dst[3] = a3[k];
            dst[4] = a4[k];
            dst[5] = a5[k];
            dst += 6;
        }
    }

    // Partial trailing strip (1..5 rows), zero-padded to MR=6.
    if (i < mc) {
        const std::size_t mr = mc - i;
        float* dst = Ap + (i / 6) * (6 * kc);
        for (std::size_t k = 0; k < kc; ++k) {
            for (std::size_t r = 0; r < mr; ++r) dst[r] = A[(i + r) * lda + k];
            for (std::size_t r = mr; r < 6; ++r) dst[r] = 0.0f;
            dst += 6;
        }
    }
}

// Packs a kc x nc row-major submatrix of B into strips of NR=16 columns.
// Full 16-column strips stream 64 bytes (2 YMM vectors = 1 cache line) per k.
void pack_b_nr16(const float* __restrict B, std::size_t ldb, float* __restrict Bp,
                 std::size_t kc, std::size_t nc) {
    std::size_t j = 0;
    for (; j + 16 <= nc; j += 16) {
        const float* src = B + j;
        float* dst = Bp + (j / 16) * (kc * 16);
        std::size_t k = 0;
        for (; k + 4 <= kc; k += 4) {
            const __m256 b00 = _mm256_loadu_ps(src + 0 * ldb);
            const __m256 b01 = _mm256_loadu_ps(src + 0 * ldb + 8);
            const __m256 b10 = _mm256_loadu_ps(src + 1 * ldb);
            const __m256 b11 = _mm256_loadu_ps(src + 1 * ldb + 8);
            const __m256 b20 = _mm256_loadu_ps(src + 2 * ldb);
            const __m256 b21 = _mm256_loadu_ps(src + 2 * ldb + 8);
            const __m256 b30 = _mm256_loadu_ps(src + 3 * ldb);
            const __m256 b31 = _mm256_loadu_ps(src + 3 * ldb + 8);

            _mm256_storeu_ps(dst + 0, b00);
            _mm256_storeu_ps(dst + 8, b01);
            _mm256_storeu_ps(dst + 16, b10);
            _mm256_storeu_ps(dst + 24, b11);
            _mm256_storeu_ps(dst + 32, b20);
            _mm256_storeu_ps(dst + 40, b21);
            _mm256_storeu_ps(dst + 48, b30);
            _mm256_storeu_ps(dst + 56, b31);

            src += 4 * ldb;
            dst += 64;
        }
        for (; k < kc; ++k) {
            _mm256_storeu_ps(dst + 0, _mm256_loadu_ps(src + 0));
            _mm256_storeu_ps(dst + 8, _mm256_loadu_ps(src + 8));
            src += ldb;
            dst += 16;
        }
    }

    if (j < nc) {
        const std::size_t nr = nc - j;
        float* dst = Bp + (j / 16) * (kc * 16);
        for (std::size_t k = 0; k < kc; ++k) {
            const float* src = B + k * ldb + j;
            std::memcpy(dst, src, nr * sizeof(float));
            std::fill_n(dst + nr, 16 - nr, 0.0f);
            dst += 16;
        }
    }
}

void pack_a_mr14(const float* __restrict A, std::size_t lda, float* __restrict Ap,
                 std::size_t mc, std::size_t kc) {
    for (std::size_t i = 0; i < mc; i += 14) {
        const std::size_t mr = std::min<std::size_t>(14, mc - i);
        float* dst = Ap + (i / 14) * (14 * kc);
        for (std::size_t k = 0; k < kc; ++k) {
            for (std::size_t r = 0; r < mr; ++r) dst[k * 14 + r] = A[(i + r) * lda + k];
            for (std::size_t r = mr; r < 14; ++r) dst[k * 14 + r] = 0.0f;
        }
    }
}

void pack_b_nr32(const float* __restrict B, std::size_t ldb, float* __restrict Bp,
                 std::size_t kc, std::size_t nc) {
    for (std::size_t j = 0; j < nc; j += 32) {
        const std::size_t nr = std::min<std::size_t>(32, nc - j);
        float* dst = Bp + (j / 32) * (kc * 32);
        if (nr == 32) {
            const float* src = B + j;
            for (std::size_t k = 0; k < kc; ++k) {
                _mm256_storeu_ps(dst + 0, _mm256_loadu_ps(src + 0));
                _mm256_storeu_ps(dst + 8, _mm256_loadu_ps(src + 8));
                _mm256_storeu_ps(dst + 16, _mm256_loadu_ps(src + 16));
                _mm256_storeu_ps(dst + 24, _mm256_loadu_ps(src + 24));
                src += ldb;
                dst += 32;
            }
        } else {
            for (std::size_t k = 0; k < kc; ++k) {
                std::memcpy(dst, B + k * ldb + j, nr * sizeof(float));
                std::fill_n(dst + nr, 32 - nr, 0.0f);
                dst += 32;
            }
        }
    }
}

}  // namespace w51
