// Task 6: the exclusive scan in one pass. This version is your scan of task 5, which reads all values twice.
#include <cuda/launch>

#include "tasks.hpp"

namespace w42 {

void scan_in_one_pass(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out) { scan(stream, in, out); }

}  // namespace w42
