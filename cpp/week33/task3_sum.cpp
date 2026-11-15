// Task 3: the sum with more than one accumulator. Now this is the sum of the
// baseline: one accumulator, thus one chain of additions that wait for each
// other. Automatic vectorization is off for this file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w33 {

float sum(std::span<const float> x) {
    const float* p = x.data();
    const std::size_t n = x.size();
    __m256 acc = _mm256_setzero_ps();
    std::size_t i = 0;
    for (; i + 8 <= n; i += 8) acc = _mm256_add_ps(acc, _mm256_loadu_ps(p + i));

    __m128 s = _mm_add_ps(_mm256_castps256_ps128(acc), _mm256_extractf128_ps(acc, 1));
    s = _mm_add_ps(s, _mm_movehl_ps(s, s));
    s = _mm_add_ss(s, _mm_shuffle_ps(s, s, 1));
    float sum = _mm_cvtss_f32(s);

    for (; i < n; ++i) sum += p[i];
    return sum;
}

}  // namespace w33
