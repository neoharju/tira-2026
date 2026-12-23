// Task 8: the depth of each character in a text with brackets. Here you need no kernel of your own: use the scan and the
// reduction of CUB, and iterators.
#include <cub/device/device_reduce.cuh>
#include <cub/device/device_scan.cuh>
#include <cuda/iterator>

#include "tasks.hpp"

namespace w42 {

bool depths(cuda::stream_ref stream, span<const char> text, span<std::int32_t> depth) {
    // TODO
    (void)stream, (void)text, (void)depth;
    return false;
}

}  // namespace w42
