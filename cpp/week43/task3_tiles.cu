// Task 3: each tile of 4,096 keys in the order of one digit. The simple version does this in the shared memory, but one
// bit after the other, with a scan of the whole block for each of them.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

void sort_tiles(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out) {
    baseline::sort_tiles(stream, in, digit, out);
}

}  // namespace w43
