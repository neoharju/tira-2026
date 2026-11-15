// Simple versions of the week 33 tasks. The benchmarks compare your code with them.
#include <immintrin.h>

#include <algorithm>
#include <cmath>

#include "tasks.hpp"

namespace w33::baseline {

// One accumulator: each addition waits for the result of the addition before it.
float sum_one_chain(std::span<const float> x) {
    const float* p = x.data();
    const std::size_t n = x.size();
    __m256 acc = _mm256_setzero_ps();
    std::size_t i = 0;
    for (; i + 8 <= n; i += 8) acc = _mm256_add_ps(acc, _mm256_loadu_ps(p + i));

    // The 8 lanes of the accumulator, added together.
    __m128 s = _mm_add_ps(_mm256_castps256_ps128(acc), _mm256_extractf128_ps(acc, 1));
    s = _mm_add_ps(s, _mm_movehl_ps(s, s));
    s = _mm_add_ss(s, _mm_shuffle_ps(s, s, 1));
    float sum = _mm_cvtss_f32(s);

    for (; i < n; ++i) sum += p[i];
    return sum;
}

// The partition of Lomuto. The `if` is a branch that depends on the values:
// for random values the CPU guesses it wrong half of the time.
std::size_t partition(std::span<std::int32_t> a, std::int32_t pivot) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < a.size(); ++i) {
        if (a[i] < pivot) {
            std::swap(a[i], a[k]);
            ++k;
        }
    }
    return k;
}

std::uint64_t SortedLatencies::max() const { return values_.empty() ? 0 : *std::ranges::max_element(values_); }

std::uint64_t SortedLatencies::percentile(double p) {
    if (values_.empty()) return 0;
    if (!sorted_) {
        std::ranges::sort(values_);
        sorted_ = true;
    }
    const auto n = static_cast<double>(values_.size());
    const auto rank = static_cast<std::uint64_t>(std::max(1.0, std::ceil(p / 100.0 * n)));
    return values_[std::min<std::uint64_t>(rank, values_.size()) - 1];
}

void run_closed_loop(Server& server, std::uint64_t requests, LatencyHistogram& histogram) {
    for (std::uint64_t i = 0; i < requests; ++i) {
        const std::uint64_t sent = server.now();
        server.request(i);
        histogram.record(server.now() - sent);
    }
}

}  // namespace w33::baseline
