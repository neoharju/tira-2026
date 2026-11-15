// Task 3: the filter with AVX-512: a compare into a mask register, and a
// compress. Now this is the loop of the baseline. Automatic vectorization is
// off for this file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w34 {

[[gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] std::size_t filter(std::span<const std::int32_t> in, std::int32_t first,
                                                                          std::int32_t last, std::span<std::int32_t> out) {
    std::size_t k = 0;
    for (const std::int32_t v : in) {
        out[k] = v;
        k += static_cast<std::size_t>((v >= first) & (v < last));
    }
    return k;
}

}  // namespace w34
