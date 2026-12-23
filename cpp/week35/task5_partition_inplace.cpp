// Task 5: a partition in place, one time with AVX2 (the table of task 4) and one
// time with AVX-512 (compress). Now the two functions use std::partition, as the
// baseline does. Automatic vectorization is off for this file.
#include <immintrin.h>

#include <algorithm>

#include "tasks.hpp"

namespace w35 {

std::size_t partition(std::span<std::int32_t> v, std::int32_t pivot) {
    const auto middle = std::partition(v.begin(), v.end(), [pivot](std::int32_t x) { return x < pivot; });
    return static_cast<std::size_t>(middle - v.begin());
}

[[gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] std::size_t partition_avx512(std::span<std::int32_t> v, std::int32_t pivot) {
    const auto middle = std::partition(v.begin(), v.end(), [pivot](std::int32_t x) { return x < pivot; });
    return static_cast<std::size_t>(middle - v.begin());
}

}  // namespace w35
