// Task 4: the values of a packed column. The simple version has one thread for each block of 1,024 rows.
#include "task_helpers.hpp"

namespace w47 {

void unpack(cuda::stream_ref stream, Packed column, span<std::int32_t> values) { baseline::unpack(stream, column, values); }

}  // namespace w47
