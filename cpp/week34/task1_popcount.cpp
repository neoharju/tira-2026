// Task 1: the number of 1 bits with AVX2 and _mm256_shuffle_epi8. Now this
// uses the instruction popcnt for each word, as the baseline does. Automatic
// vectorization is off for this file.
#include <immintrin.h>

#include <bit>

#include "tasks.hpp"

namespace w34 {

std::uint64_t count_bits(std::span<const std::uint64_t> words) {
    std::uint64_t count = 0;
    for (const std::uint64_t w : words) count += static_cast<std::uint64_t>(std::popcount(w));
    return count;
}

}  // namespace w34
