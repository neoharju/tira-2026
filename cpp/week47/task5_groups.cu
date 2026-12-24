// Task 5: groups with a count, a sum, a minimum and a maximum. In the simple version, each row needs four atomic operations.
#include "task_helpers.hpp"

namespace w47 {

std::uint32_t group_by(cuda::stream_ref stream, span<const std::uint32_t> keys, span<const std::int32_t> values, span<Group> groups) { return baseline::group_by(stream, keys, values, groups); }

}  // namespace w47
