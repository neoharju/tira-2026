// Task 3: the sum of all values. In the simple version, each thread adds its value to the same number in the memory of the
// GPU. Let the threads of a warp and of a block put their sums together first.
#include <cuda/launch>

#include "tasks.hpp"

namespace w42 {

std::uint64_t sum(cuda::stream_ref stream, span<const std::uint32_t> values) { return baseline::sum(stream, values); }

}  // namespace w42
