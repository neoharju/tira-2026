// Task 3: a sum with nulls and a check for overflow, with AVX2: compute all
// rows, and use the validity bits only for the result and for the check. Now
// this is the loop of the baseline: a branch for each row. Automatic
// vectorization is off for this file.
#include <immintrin.h>

#include <algorithm>

#include "tasks.hpp"

namespace w36 {

bool add_checked(std::span<const std::int32_t> a, std::span<const std::uint8_t> a_valid, std::span<const std::int32_t> b,
                 std::span<const std::uint8_t> b_valid, std::span<std::int32_t> out, std::span<std::uint8_t> out_valid) {
    std::ranges::fill(out_valid, 0);
    for (std::size_t i = 0; i < a.size(); ++i) {
        if (is_valid(a_valid, i) && is_valid(b_valid, i)) {
            if (__builtin_add_overflow(a[i], b[i], &out[i])) return false;
            out_valid[i / 8] = static_cast<std::uint8_t>(out_valid[i / 8] | 1u << (i % 8));
        }
    }
    return true;
}

}  // namespace w36
