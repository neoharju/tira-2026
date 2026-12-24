// Task 2: a sort for more keys than the GPU has room for. The simple version merges the sorted runs on the host.
#include "task_helpers.hpp"

namespace w48 {

void sort_large(cuda::device_ref device, span<std::uint32_t> keys, span<std::uint32_t> sorted, std::size_t memory) { baseline::sort_large(device, keys, sorted, memory); }

}  // namespace w48
