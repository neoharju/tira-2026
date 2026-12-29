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

            // Rows 4..5 paired with zeros -> 2 floats per column in each 128-bit lane
            const __m256 t4 = _mm256_unpacklo_ps(r4, r5);
            const __m256 t5 = _mm256_unpackhi_ps(r4, r5);
            const __m256 q4 = _mm256_shuffle_ps(t4, z, 0x44);   // col 0 | col 4 (rows 4..5)
            const __m256 q5 = _mm256_shuffle_ps(t4, z, 0xEE);   // col 1 | col 5 (rows 4..5)
            const __m256 q6 = _mm256_shuffle_ps(t5, z, 0x44);   // col 2 | col 6 (rows 4..5)
            const __m256 q7 = _mm256_shuffle_ps(t5, z, 0xEE);   // col 3 | col 7 (rows 4..5)

            // Pack all 48 floats into 6 full 256-bit YMM stores (192 bytes) using
            // in-lane shuffles + 6 vperm2f128s (half the store uops of 128-bit stores!).
            const __m256 p0_mid = _mm256_shuffle_ps(q4, q1, 0x44);  // [c0[4..5], c1[0..1] | c4[4..5], c5[0..1]]
            const __m256 p0_hi  = _mm256_shuffle_ps(q1, q5, 0x4E);  // [c1[2..5]           | c5[2..5]          ]
            const __m256 p2_mid = _mm256_shuffle_ps(q6, q3, 0x44);  // [c2[4..5], c3[0..1] | c6[4..5], c7[0..1]]
            const __m256 p2_hi  = _mm256_shuffle_ps(q3, q7, 0x4E);  // [c3[2..5]           | c7[2..5]          ]

            _mm256_storeu_ps(dst + 0,  _mm256_permute2f128_ps(q0,     p0_mid, 0x20));
            _mm256_storeu_ps(dst + 8,  _mm256_permute2f128_ps(p0_hi,  q2,     0x20));
            _mm256_storeu_ps(dst + 16, _mm256_permute2f128_ps(p2_mid, p2_hi,  0x20));
            _mm256_storeu_ps(dst + 24, _mm256_permute2f128_ps(q0,     p0_mid, 0x31));
            _mm256_storeu_ps(dst + 32, _mm256_permute2f128_ps(p0_hi,  q2,     0x31));
            _mm256_storeu_ps(dst + 40, _mm256_permute2f128_ps(p2_mid, p2_hi,  0x31));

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
// Full 16-column strips stream 64 bytes (2 YMM vectors = 1 cache line) per k
// using a single sequential write stream to avoid 4K-aliasing across strips.
void pack_b_nr16(const float* __restrict B, std::size_t ldb, float* __restrict Bp,
                 std::size_t kc, std::size_t nc) {
    const std::size_t strip_stride = kc * 16;
    std::size_t j = 0;
    for (; j + 16 <= nc; j += 16) {
        const float* src = B + j;
        float* dst = Bp + (j / 16) * strip_stride;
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
        float* dst = Bp + (j / 16) * strip_stride;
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
