// Task 5: the transpose of 8 x 8 floats in AVX2 registers: 8 loads, three steps
// of shuffles, 8 stores. Now this moves one value at a time. Automatic
// vectorization is off for this file, so the speed must come from your
// intrinsics.
#include <immintrin.h>

#include "tasks.hpp"

namespace w33 {

void transpose8(const float* in, std::size_t in_stride, float* out, std::size_t out_stride) {
    for (std::size_t r = 0; r < 8; ++r)
        for (std::size_t c = 0; c < 8; ++c) out[c * out_stride + r] = in[r * in_stride + c];
}

}  // namespace w33
