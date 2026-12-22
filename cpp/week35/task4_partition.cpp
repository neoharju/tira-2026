// Task 4: a partition into a second array with AVX2: a compare, a table of 256
// patterns and a permute. Now this is the loop of the baseline: one value at a
// time, without a branch. Automatic vectorization is off for this file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w35 {

std::size_t partition_copy(std::span<const std::int32_t> in, std::int32_t pivot, std::span<std::int32_t> out) {
    std::size_t left = 0, right = in.size();
    for (const std::int32_t x : in) {
        out[left] = x;
        out[right - 1] = x;
        const bool small = x < pivot;
        left += small;
        right -= !small;
    }
    return left;
}

}  // namespace w35
