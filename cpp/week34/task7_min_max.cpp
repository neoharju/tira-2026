// Task 7: the smallest and the largest value with std::simd. Do not use
// intrinsics: the same source must compile for 4, 8 and 16 floats in a
// register. Now this handles one value at a time. This file is compiled as
// C++26, without automatic vectorization.
#include <simd>

#include <limits>

#include "tasks.hpp"

namespace w34 {

MinMax min_max(std::span<const float> x) {
    MinMax r{std::numeric_limits<float>::infinity(), -std::numeric_limits<float>::infinity()};
    for (const float v : x) {
        r.min = v < r.min ? v : r.min;
        r.max = v > r.max ? v : r.max;
    }
    return r;
}

}  // namespace w34
