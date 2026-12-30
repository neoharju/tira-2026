#include <cstddef>

#include "tasks.hpp"

extern "C" void w51_ukernel_avx2_6x16(std::size_t kc, const float* Ap, const float* Bp,
                                      float* C, std::size_t ldc, int accumulate);

namespace w51 {

void ukernel_avx2_6x16(std::size_t kc, const float* Ap, const float* Bp,
                       float* C, std::size_t ldc, bool accumulate) {
    w51_ukernel_avx2_6x16(kc, Ap, Bp, C, ldc, accumulate ? 1 : 0);
}

}  // namespace w51
