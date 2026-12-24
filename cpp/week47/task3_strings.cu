// Task 3: a new column with some of the strings. The simple version has one thread for each string.
#include "task_helpers.hpp"

namespace w47 {

GpuStrings copy_strings(cuda::stream_ref stream, Strings strings, span<const std::uint32_t> rows) { return baseline::copy_strings(stream, strings, rows); }

}  // namespace w47
