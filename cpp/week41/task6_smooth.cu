// Task 6: this code has three bugs. The tests of the preset gpu don't have to find all of them, but the preset
// gpu-debug does. Read what compute-sanitizer prints, and repair the code.
#include <cuda/launch>

#include "tasks.hpp"

namespace w41 {

namespace {

constexpr int block = 256;

// Each block copies its values and one more on each side into the shared memory, and then it computes the averages.
__global__ void smooth_kernel(span<const float> in, span<float> out) {
    __shared__ float copy[block + 2];
    const int t = cuda::gpu_thread.rank(cuda::block);
    const int first = cuda::block.rank(cuda::grid) * block;
    const int n = static_cast<int>(in.size());

    if (first + t < n) copy[t + 1] = in[first + t];
    if (t == 0) copy[0] = in[first - 1];
    if (t == block - 1) copy[block + 1] = in[first + block];

    const int i = first + t;
    if (i >= n) return;
    if (i == 0) {
        out[i] = (copy[t + 1] + copy[t + 2]) / 2;
    } else if (i == n - 1) {
        out[i] = (copy[t] + copy[t + 1]) / 2;
    } else {
        out[i] = (copy[t] + copy[t + 1] + copy[t + 2]) / 3;
    }
}

}  // namespace

void smooth(cuda::stream_ref stream, span<const float> in, span<float> out) {
    const int blocks = static_cast<int>(in.size()) / block;
    cuda::launch(stream, cuda::make_config(cuda::block_dims<block>(), cuda::grid_dims(blocks)), smooth_kernel, in, out);
}

}  // namespace w41
