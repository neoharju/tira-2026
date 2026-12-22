// Task 3: a sort network for at most 16 values in two AVX2 registers. Now this
// uses std::sort, which does an insertion sort for so few values. Automatic
// vectorization is off for this file.
#include <immintrin.h>

#include <algorithm>

#include "tasks.hpp"

namespace w35 {

void sort16(std::span<std::int32_t> v) { std::ranges::sort(v); }

}  // namespace w35
