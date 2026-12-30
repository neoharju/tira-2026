// Task 1: blend two images on the GPU. The launch is ready. Write the kernel.
#include <cuda/launch>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w41 {

namespace {

__global__ void blend_kernel(span<const Rgba> top, span<const Rgba> bottom, span<Rgba> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    // TODO: compute out[i]. The last block can have more threads than there are pixels left.
}

}  // namespace

void blend(cuda::stream_ref stream, span<const Rgba> top, span<const Rgba> bottom, span<Rgba> out) {
    if (out.empty()) return;
    cuda::launch(stream, tira::distribute<256>(out.size()), blend_kernel, top, bottom, out);
}

}  // namespace w41
