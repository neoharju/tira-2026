// Task 2: the transpose of a matrix. The simple version is right, but its warps store each value into another sector.
// Write a kernel whose blocks copy a tile of the matrix into the shared memory first.
#include <cuda/launch>

#include "tasks.hpp"

namespace w42 {

void transpose(cuda::stream_ref stream, span<const std::uint32_t> in, int width, int height, span<std::uint32_t> out) {
    baseline::transpose(stream, in, width, height, out);
}

}  // namespace w42
