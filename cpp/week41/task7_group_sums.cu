// Task 7: many small sums. This version starts one kernel for each group. Do it with one launch for all groups.
#include "tasks.hpp"

namespace w41 {

void group_sums(cuda::stream_ref stream, span<const std::int32_t> values, span<const std::uint32_t> starts,
                span<std::int64_t> out) {
    baseline::group_sums(stream, values, starts, out);
}

}  // namespace w41
