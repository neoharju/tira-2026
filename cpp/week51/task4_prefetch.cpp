#include <cstddef>

#include "tasks.hpp"

extern "C" void w51_ukernel_avx2_6x16_prefetch(std::size_t kc, const float* Ap, const float* Bp,
                                               float* C, std::size_t ldc, int accumulate,
                                               const float* Ap_next);

namespace w51 {

void ukernel_avx2_6x16_prefetch(std::size_t kc, const float* Ap, const float* Bp,
                                float* C, std::size_t ldc, bool accumulate,
                                const float* Ap_next) {
    w51_ukernel_avx2_6x16_prefetch(kc, Ap, Bp, C, ldc, accumulate ? 1 : 0, Ap_next);
}

}  // namespace w51
