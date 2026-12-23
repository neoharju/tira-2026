// Task 2: which thread computes which pixel? Choose the size of the grid, and write the kernel.
#include <cuda/launch>

#include "tasks.hpp"

namespace w41 {

namespace {

__global__ void places_kernel(int width, int height, span<Place> out) {
    // TODO: ask cuda::block, cuda::warp and cuda::gpu_thread for the place of this thread, and write it into the
    // pixel that this thread computes.
}

}  // namespace

void places(cuda::stream_ref stream, int width, int height, span<Place> out) {
    const auto config = cuda::make_config(cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(1, 1)));  // TODO: more blocks
    cuda::launch(stream, config, places_kernel, width, height, out);
}

}  // namespace w41
