// Task 4: put the values back between the nulls with AVX-512 (expand). Now
// this is the loop of the baseline. Automatic vectorization is off for this
// file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w34 {

[[gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] void expand(std::span<const std::int32_t> values,
                                                                    std::span<const std::uint8_t> valid, std::int32_t null,
                                                                    std::span<std::int32_t> out) {
    std::size_t next = 0;
    for (std::size_t i = 0; i < out.size(); ++i) {
        if ((valid[i / 8] >> (i % 8) & 1) != 0) {
            out[i] = values[next++];
        } else {
            out[i] = null;
        }
    }
}

}  // namespace w34
