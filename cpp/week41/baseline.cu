// The simple versions of the tasks 4, 7 and 8.
#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/launch>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w41::baseline {

namespace {

// One thread for each pixel. The 32 threads of a warp have 32 pixels next to each other in a row.
__global__ void mandelbrot_kernel(View view, int width, std::uint32_t limit, span<std::uint32_t> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= out.size()) return;
    const auto w = static_cast<std::size_t>(width);
    const int x = static_cast<int>(i % w), y = static_cast<int>(i / w);
    out[i] = mandelbrot_steps(point_of(view, x, y), limit);
}

// The sum of one group. Each of the 128 threads adds up its share, and then all shares go into the result.
__global__ void sum_kernel(span<const std::int32_t> values, std::int64_t* sum) {
    std::int64_t mine = 0;
    for (std::size_t i = cuda::gpu_thread.rank(cuda::block); i < values.size(); i += 128) mine += values[i];
    cuda::atomic_ref<std::int64_t, cuda::thread_scope_device>{*sum}.fetch_add(mine, cuda::std::memory_order_relaxed);
}

__global__ void accelerations_kernel(span<const Body> bodies, float softening, span<Acceleration> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= bodies.size()) return;
    Acceleration a{0, 0, 0, 0};
    for (std::size_t j = 0; j < bodies.size(); ++j) {
        const float dx = bodies[j].x - bodies[i].x;
        const float dy = bodies[j].y - bodies[i].y;
        const float dz = bodies[j].z - bodies[i].z;
        const float distance = sqrt(dx * dx + dy * dy + dz * dz + softening);
        const float weight = bodies[j].mass * (1.0 / pow(distance, 3.0));
        a.x += weight * dx;
        a.y += weight * dy;
        a.z += weight * dz;
    }
    out[i] = a;
}

}  // namespace

void mandelbrot(cuda::stream_ref stream, View view, int width, int height, std::uint32_t limit, span<std::uint32_t> out) {
    if (width <= 0 || height <= 0 || out.empty()) return;
    cuda::launch(stream, tira::distribute<256>(static_cast<std::size_t>(width) * static_cast<std::size_t>(height)), mandelbrot_kernel, view, width, limit, out);
}

void group_sums(cuda::stream_ref stream, span<const std::int32_t> values, span<const std::uint32_t> starts,
                span<std::int64_t> out) {
    if (out.empty()) return;
    // The host needs the starts of the groups for the launches, but they are in the memory of the GPU.
    std::vector<std::uint32_t> bounds(starts.size());
    cuda::copy_bytes(stream, starts, bounds);
    cuda::fill_bytes(stream, out, 0);
    stream.sync();
    const auto config = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(1));
    for (std::size_t g = 0; g < out.size(); ++g)
        cuda::launch(stream, config, sum_kernel, values.subspan(bounds[g], bounds[g + 1] - bounds[g]), out.data() + g);
}

void accelerations(cuda::stream_ref stream, span<const Body> bodies, float softening, span<Acceleration> out) {
    if (bodies.empty()) return;
    cuda::launch(stream, tira::distribute<256>(bodies.size()), accelerations_kernel, bodies, softening, out);
}

}  // namespace w41::baseline
