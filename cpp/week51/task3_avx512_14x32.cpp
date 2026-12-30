#include <immintrin.h>

#include <cstddef>

#include "asm_bench.hpp"
#include "tasks.hpp"

extern "C" void w51_ukernel_avx512_14x32(std::size_t kc, const float* Ap, const float* Bp,
                                         float* C, std::size_t ldc, int accumulate);

namespace w51 {

namespace {
// Zero-copy strided AVX2 6x16 helper used by the non-AVX-512 fallback: reads
// directly from stride-14 Ap and stride-32 Bp with zero temporary copies.
inline void avx2_subtile_6x16(std::size_t kc, const float* __restrict Ap, std::size_t a_row_off,
                              const float* __restrict Bp, std::size_t b_col_off,
                              float* __restrict C, std::size_t ldc, bool accumulate) noexcept {
    __m256 c00, c01, c10, c11, c20, c21, c30, c31, c40, c41, c50, c51;
    if (accumulate) {
        c00 = _mm256_loadu_ps(C + 0 * ldc + 0);
        c01 = _mm256_loadu_ps(C + 0 * ldc + 8);
        c10 = _mm256_loadu_ps(C + 1 * ldc + 0);
        c11 = _mm256_loadu_ps(C + 1 * ldc + 8);
        c20 = _mm256_loadu_ps(C + 2 * ldc + 0);
        c21 = _mm256_loadu_ps(C + 2 * ldc + 8);
        c30 = _mm256_loadu_ps(C + 3 * ldc + 0);
        c31 = _mm256_loadu_ps(C + 3 * ldc + 8);
        c40 = _mm256_loadu_ps(C + 4 * ldc + 0);
        c41 = _mm256_loadu_ps(C + 4 * ldc + 8);
        c50 = _mm256_loadu_ps(C + 5 * ldc + 0);
        c51 = _mm256_loadu_ps(C + 5 * ldc + 8);
    } else {
        c00 = c01 = c10 = c11 = c20 = c21 = c30 = c31 = c40 = c41 = c50 = c51 = _mm256_setzero_ps();
    }
    const float* a = Ap + a_row_off;
    const float* b = Bp + b_col_off;
    for (std::size_t k = 0; k < kc; ++k) {
        const __m256 b0 = _mm256_loadu_ps(b + 0);
        const __m256 b1 = _mm256_loadu_ps(b + 8);
        const __m256 a0 = _mm256_broadcast_ss(a + 0);
        c00 = _mm256_fmadd_ps(a0, b0, c00);
        c01 = _mm256_fmadd_ps(a0, b1, c01);
        const __m256 a1 = _mm256_broadcast_ss(a + 1);
        c10 = _mm256_fmadd_ps(a1, b0, c10);
        c11 = _mm256_fmadd_ps(a1, b1, c11);
        const __m256 a2 = _mm256_broadcast_ss(a + 2);
        c20 = _mm256_fmadd_ps(a2, b0, c20);
        c21 = _mm256_fmadd_ps(a2, b1, c21);
        const __m256 a3 = _mm256_broadcast_ss(a + 3);
        c30 = _mm256_fmadd_ps(a3, b0, c30);
        c31 = _mm256_fmadd_ps(a3, b1, c31);
        const __m256 a4 = _mm256_broadcast_ss(a + 4);
        c40 = _mm256_fmadd_ps(a4, b0, c40);
        c41 = _mm256_fmadd_ps(a4, b1, c41);
        const __m256 a5 = _mm256_broadcast_ss(a + 5);
        c50 = _mm256_fmadd_ps(a5, b0, c50);
        c51 = _mm256_fmadd_ps(a5, b1, c51);
        a += 14;
        b += 32;
    }
    _mm256_storeu_ps(C + 0 * ldc + 0, c00);
    _mm256_storeu_ps(C + 0 * ldc + 8, c01);
    _mm256_storeu_ps(C + 1 * ldc + 0, c10);
    _mm256_storeu_ps(C + 1 * ldc + 8, c11);
    _mm256_storeu_ps(C + 2 * ldc + 0, c20);
    _mm256_storeu_ps(C + 2 * ldc + 8, c21);
    _mm256_storeu_ps(C + 3 * ldc + 0, c30);
    _mm256_storeu_ps(C + 3 * ldc + 8, c31);
    _mm256_storeu_ps(C + 4 * ldc + 0, c40);
    _mm256_storeu_ps(C + 4 * ldc + 8, c41);
    _mm256_storeu_ps(C + 5 * ldc + 0, c50);
    _mm256_storeu_ps(C + 5 * ldc + 8, c51);
}

inline void avx2_subtile_2x32(std::size_t kc, const float* __restrict Ap, std::size_t a_row_off,
                              const float* __restrict Bp, float* __restrict C, std::size_t ldc,
                              bool accumulate) noexcept {
    __m256 c00, c01, c02, c03, c10, c11, c12, c13;
    if (accumulate) {
        c00 = _mm256_loadu_ps(C + 0 * ldc + 0);
        c01 = _mm256_loadu_ps(C + 0 * ldc + 8);
        c02 = _mm256_loadu_ps(C + 0 * ldc + 16);
        c03 = _mm256_loadu_ps(C + 0 * ldc + 24);
        c10 = _mm256_loadu_ps(C + 1 * ldc + 0);
        c11 = _mm256_loadu_ps(C + 1 * ldc + 8);
        c12 = _mm256_loadu_ps(C + 1 * ldc + 16);
        c13 = _mm256_loadu_ps(C + 1 * ldc + 24);
    } else {
        c00 = c01 = c02 = c03 = c10 = c11 = c12 = c13 = _mm256_setzero_ps();
    }
    const float* a = Ap + a_row_off;
    const float* b = Bp;
    for (std::size_t k = 0; k < kc; ++k) {
        const __m256 b0 = _mm256_loadu_ps(b + 0);
        const __m256 b1 = _mm256_loadu_ps(b + 8);
        const __m256 b2 = _mm256_loadu_ps(b + 16);
        const __m256 b3 = _mm256_loadu_ps(b + 24);
        const __m256 a0 = _mm256_broadcast_ss(a + 0);
        const __m256 a1 = _mm256_broadcast_ss(a + 1);
        c00 = _mm256_fmadd_ps(a0, b0, c00);
        c01 = _mm256_fmadd_ps(a0, b1, c01);
        c02 = _mm256_fmadd_ps(a0, b2, c02);
        c03 = _mm256_fmadd_ps(a0, b3, c03);
        c10 = _mm256_fmadd_ps(a1, b0, c10);
        c11 = _mm256_fmadd_ps(a1, b1, c11);
        c12 = _mm256_fmadd_ps(a1, b2, c12);
        c13 = _mm256_fmadd_ps(a1, b3, c13);
        a += 14;
        b += 32;
    }
    _mm256_storeu_ps(C + 0 * ldc + 0, c00);
    _mm256_storeu_ps(C + 0 * ldc + 8, c01);
    _mm256_storeu_ps(C + 0 * ldc + 16, c02);
    _mm256_storeu_ps(C + 0 * ldc + 24, c03);
    _mm256_storeu_ps(C + 1 * ldc + 0, c10);
    _mm256_storeu_ps(C + 1 * ldc + 8, c11);
    _mm256_storeu_ps(C + 1 * ldc + 16, c12);
    _mm256_storeu_ps(C + 1 * ldc + 24, c13);
}
}  // namespace

void ukernel_avx512_14x32(std::size_t kc, const float* Ap, const float* Bp,
                          float* C, std::size_t ldc, bool accumulate) {
    if (tira::asm_util::has_avx512f()) {
        w51_ukernel_avx512_14x32(kc, Ap, Bp, C, ldc, accumulate ? 1 : 0);
        return;
    }
    avx2_subtile_6x16(kc, Ap, 0, Bp, 0, C + 0 * ldc + 0, ldc, accumulate);
    avx2_subtile_6x16(kc, Ap, 0, Bp, 16, C + 0 * ldc + 16, ldc, accumulate);
    avx2_subtile_6x16(kc, Ap, 6, Bp, 0, C + 6 * ldc + 0, ldc, accumulate);
    avx2_subtile_6x16(kc, Ap, 6, Bp, 16, C + 6 * ldc + 16, ldc, accumulate);
    avx2_subtile_2x32(kc, Ap, 12, Bp, C + 12 * ldc, ldc, accumulate);
}

bool has_avx512_14x32_symbol() noexcept {
    auto* volatile fn = &w51_ukernel_avx512_14x32;
    return fn != nullptr;
}

}  // namespace w51
