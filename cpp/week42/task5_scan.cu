// Task 5: the exclusive scan. The simple version starts a kernel for each distance 1, 2, 4, ... Do it in three steps.
#include <cuda/launch>

#include "tasks.hpp"

namespace w42 {

void scan(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out) { baseline::scan(stream, in, out); }

}  // namespace w42
