// Task 7: copy the values that are smaller than `limit`, and keep their order. The simple version has three kernels, and it
// stores two more numbers for each value. Do it in one pass.
#include <cuda/launch>

#include "tasks.hpp"

namespace w42 {

std::size_t filter(cuda::stream_ref stream, span<const std::uint32_t> in, std::uint32_t limit, span<std::uint32_t> out) {
    return baseline::filter(stream, in, limit, out);
}

}  // namespace w42
