// Task 2: the selection vector of task 1 with SIMD, for two families of CPUs.
//
// AVX-512: a compare of 16 values gives a mask, and compress moves the row
// numbers of the 1 bits together. AVX2: a compare of 8 values gives a mask of 8
// bits, and a table has the positions of the 1 bits of each mask. Now the two
// functions are the loop of the baseline. Automatic vectorization is off for
// this file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w36 {

[[gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] std::size_t select_range_avx512(std::span<const std::int32_t> col, std::int32_t lo,
                                                                                      std::int32_t hi, std::span<std::uint16_t> sel) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < col.size(); ++i)
        if (col[i] >= lo && col[i] < hi) sel[k++] = static_cast<std::uint16_t>(i);
    return k;
}

std::size_t select_range_avx2(std::span<const std::int32_t> col, std::int32_t lo, std::int32_t hi, std::span<std::uint16_t> sel) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < col.size(); ++i)
        if (col[i] >= lo && col[i] < hi) sel[k++] = static_cast<std::uint16_t>(i);
    return k;
}

}  // namespace w36
