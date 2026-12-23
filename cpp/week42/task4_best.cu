// Task 4: the largest sum of a sublist.
#include <cuda/launch>

#include "tasks.hpp"

namespace w42 {

std::int64_t best_sum(cuda::stream_ref stream, span<const std::int32_t> values) {
    // TODO: what do we have to know about a part of the list, so that we can put two neighbouring parts together?
    (void)stream, (void)values;
    return 0;
}

}  // namespace w42
