#include <algorithm>
#include <cstddef>

#include "tasks.hpp"

extern "C" void w50_ports_dual_dot(const float* x, const float* y, std::size_t n,
                                   double* out_xx, double* out_xy);

namespace w50 {

DualDotResult dual_dot_energy(std::span<const float> x, std::span<const float> y) {
    DualDotResult res{};
    w50_ports_dual_dot(x.data(), y.data(), std::min(x.size(), y.size()), &res.sum_xx, &res.sum_xy);
    return res;
}

}  // namespace w50
