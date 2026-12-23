// Task 3: many small products, one for each warp. This version starts the right number of warps, but they only store zeros. A lane
// has to load its numbers of a and b, call mma_16x8x8 and store its numbers of c.
#include "task_helpers.hpp"

namespace w45 {

namespace {

__global__ void small_products_kernel(span<const half> a, span<const half> b, span<float> c) {
    const auto product = static_cast<std::size_t>(cuda::warp.rank(cuda::grid));
    if (product >= c.size() / 128) return;
    const auto lane = static_cast<int>(cuda::gpu_thread.rank(cuda::warp));
    for (int i = lane; i < 128; i += 32) c[product * 128 + i] = 0;
}

}  // namespace

void small_products(cuda::stream_ref stream, span<const half> a, span<const half> b, span<float> c) {
    cuda::launch(stream, cuda::distribute<256>(c.size() / 128 * 32), small_products_kernel, a, b, c);
}

}  // namespace w45
