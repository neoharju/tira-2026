// The baselines that handle one value at a time. This file is compiled without
// automatic vectorization (see CMakeLists.txt).
#include <cmath>

#include "tasks.hpp"

namespace w33::baseline {

void transpose8(const float* in, std::size_t in_stride, float* out, std::size_t out_stride) {
    for (std::size_t r = 0; r < 8; ++r)
        for (std::size_t c = 0; c < 8; ++c) out[c * out_stride + r] = in[r * in_stride + c];
}

void transpose(std::span<const float> in, std::span<float> out, std::size_t rows, std::size_t cols) {
    for (std::size_t r = 0; r < rows; ++r)
        for (std::size_t c = 0; c < cols; ++c) out[c * rows + r] = in[r * cols + c];
}

void poly_eval(std::span<const float> x, std::span<const float> coeff, std::span<float> out) {
    for (std::size_t i = 0; i < x.size(); ++i) {
        float r = 0;
        if (!coeff.empty()) {
            r = coeff.back();
            for (std::size_t k = coeff.size() - 1; k-- > 0;) r = std::fma(r, x[i], coeff[k]);
        }
        out[i] = r;
    }
}

}  // namespace w33::baseline
