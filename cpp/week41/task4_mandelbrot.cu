// Task 4: the Mandelbrot set. This version is correct, but the lanes of a warp wait for each other. Give a lane the
// next pixel as soon as it's done with its own.
#include <cuda/launch>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w41 {

namespace {

__global__ void mandelbrot_kernel(View view, int width, std::uint32_t limit, span<std::uint32_t> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= out.size()) return;
    const auto w = static_cast<std::size_t>(width);
    const int x = static_cast<int>(i % w), y = static_cast<int>(i / w);
    out[i] = mandelbrot_steps(point_of(view, x, y), limit);
}

}  // namespace

void mandelbrot(cuda::stream_ref stream, View view, int width, int height, std::uint32_t limit, span<std::uint32_t> out) {
    if (width <= 0 || height <= 0 || out.empty()) return;
    cuda::launch(stream, tira::distribute<256>(static_cast<std::size_t>(width) * static_cast<std::size_t>(height)), mandelbrot_kernel, view, width, limit, out);
}

}  // namespace w41
