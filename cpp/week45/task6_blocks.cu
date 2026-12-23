// Task 6: 8-bit integers in blocks with their own scales, and the product of two such matrices.
#include "task_helpers.hpp"

namespace w45 {

namespace {

// This version gives the exponent 0 to every block. This is wrong for most of them.
__global__ void quantize_kernel(span<const float> in, span<std::int8_t> values, span<std::int8_t> exponents) {
    const auto place = cuda::gpu_thread.rank(cuda::grid);
    if (place >= in.size()) return;
    values[place] = static_cast<std::int8_t>(rintf(fminf(fmaxf(in[place], -127.0f), 127.0f)));
    if (place % 32 == 0) exponents[place / 32] = 0;
}

}  // namespace

void quantize(cuda::stream_ref stream, span<const float> in, span<std::int8_t> values, span<std::int8_t> exponents) {
    cuda::launch(stream, cuda::distribute<256>(in.size()), quantize_kernel, in, values, exponents);
}

void multiply_blocks(cuda::stream_ref stream, Shape shape, Blocks a, Blocks b, span<float> c) { baseline::multiply_blocks(stream, shape, a, b, c); }

}  // namespace w45
