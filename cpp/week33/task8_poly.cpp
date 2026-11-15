// Task 8: the polynomial with AVX2, FMA and OpenMP threads. Now this is the
// loop of the baseline: one thread, one value at a time. Automatic
// vectorization is off for this file.
#include <immintrin.h>
#include <omp.h>

#include <cmath>

#include "tasks.hpp"

namespace w33 {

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

}  // namespace w33
