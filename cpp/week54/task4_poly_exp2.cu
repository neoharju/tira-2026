// Task 4: FlashAttention-4 degree-3 minimax polynomial exp2 on FMA pipes vs SFU ex2.approx.ftz.f32.
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

__global__ void exp2_poly_fma_kernel(const float* __restrict__ in, float* __restrict__ out, int n) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= n) return;
    out[i] = ptx::exp2_poly_fma(in[i]);
}

// Dual-pipe softmax-style workload: interleaves 3 SFU ex2.approx ops with 1 FMA minimax poly op
// per 4-wide iteration so the 16-wide SFU and 64-wide FMA pipes run concurrently without stalling.
__global__ void exp2_dual_pipe_kernel(const float* __restrict__ in, float* __restrict__ out, int n,
                                      int iters) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= n) return;
    const float x = in[i];
    float acc0 = 0.0f, acc1 = 0.0f, acc2 = 0.0f, acc3 = 0.0f;
    for (int k = 0; k < iters; ++k) {
        const float shift = static_cast<float>(k & 7) * 0.125f;
        acc0 += ptx::exp2_sfu(x - shift);
        acc1 += ptx::exp2_sfu(x - shift - 0.25f);
        acc2 += ptx::exp2_sfu(x - shift - 0.50f);
        acc3 += ptx::exp2_poly_softmax_fma(x - shift - 0.75f);
    }
    out[i] = (acc0 + acc1) + (acc2 + acc3);
}

}  // namespace

void exp2_poly_fma(cuda::stream_ref stream, span<const float> in, span<float> out) {
    const int n = static_cast<int>(in.size());
    cuda::launch(stream, cuda::distribute<256>(n), exp2_poly_fma_kernel, in.data(), out.data(), n);
}

void exp2_dual_pipe(cuda::stream_ref stream, span<const float> in, span<float> out, int iters) {
    const int n = static_cast<int>(in.size());
    cuda::launch(stream, cuda::distribute<256>(n), exp2_dual_pipe_kernel, in.data(), out.data(), n, iters);
}

}  // namespace w54
