// Task 5: decode a dictionary column with an AVX2 gather, and check the codes.
// Now this is the loop of the baseline. Automatic vectorization is off for this
// file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w34 {

bool decode(std::span<const std::uint32_t> codes, std::span<const float> quantity, std::span<const float> price,
            std::span<float> out) {
    for (std::size_t i = 0; i < codes.size(); ++i) {
        if (codes[i] >= price.size()) return false;
        out[i] = price[codes[i]] * quantity[i];
    }
    return true;
}

}  // namespace w34
