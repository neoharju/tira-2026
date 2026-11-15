// Task 4: the partition without a branch that depends on the values. Now this
// is the partition of the baseline: the `if` is such a branch.
#include <utility>

#include "tasks.hpp"

namespace w33 {

std::size_t partition(std::span<std::int32_t> a, std::int32_t pivot) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < a.size(); ++i) {
        if (a[i] < pivot) {
            std::swap(a[i], a[k]);
            ++k;
        }
    }
    return k;
}

}  // namespace w33
