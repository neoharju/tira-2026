// Task 6: a join. In the simple version, the table has one slot for each row of the small table, and both passes have one thread for each
// row of the large table.
#include "task_helpers.hpp"

namespace w47 {

cuda::device_buffer<RowPair> join(cuda::stream_ref stream, span<const std::uint32_t> small, span<const std::uint32_t> large) { return baseline::join(stream, small, large); }

}  // namespace w47
