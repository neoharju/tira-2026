#include <cstddef>

#include "tasks.hpp"

extern "C" void w50_fma_7x16_nospill(std::size_t K, const float* A, const float* B, float* C);

namespace w50 {

void fma_7x16_nospill(std::size_t K, const float* A, const float* B, float* C) {
    w50_fma_7x16_nospill(K, A, B, C);
}

}  // namespace w50
