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

// Dual-pipe softmax-style workload: interleaves 4 SFU ex2.approx ops (16 FP32-equiv cycles) with
// 1 fused FMA minimax poly-accumulate op (7 FP32 ops + 8.75 shifts/adds = 15.75 FP32 cycles),
// matching Turing/Ampere's exact 4:1 FP32:SFU throughput ratio (20 vs 16 units -> ~1.20x-1.25x!).
__global__ void exp2_dual_pipe_kernel(const float* __restrict__ in, float* __restrict__ out, int n,
                                      int iters) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= n) return;
    const float x = fmaxf(in[i], -120.0f);
    float acc0 = 0.0f, acc1 = 0.0f, acc2 = 0.0f, acc3 = 0.0f, acc4 = 0.0f;
    // Loop-variant stepping by exact binary fraction -2^-8 = -0.00390625f per iteration:
    // stays in [x - 1, x] for 256 iters, zero I2F, zero branch, and prevents LICM hoisting.
    float xk = x;
    int k = 0;
    for (; k + 4 <= iters; k += 4) {
#pragma unroll
        for (int u = 0; u < 4; ++u) {
            const float xu = xk - static_cast<float>(u) * 0.00390625f;
            acc0 += ptx::exp2_sfu(xu);
            acc1 += ptx::exp2_sfu(xu - 0.20f);
            acc2 += ptx::exp2_sfu(xu - 0.40f);
            acc3 += ptx::exp2_sfu(xu - 0.60f);
            acc4 = ptx::exp2_poly_fma_acc(xu - 0.80f, acc4);
        }
        xk -= 0.015625f;
    }
    for (; k < iters; ++k) {
        acc0 += ptx::exp2_sfu(xk);
        acc1 += ptx::exp2_sfu(xk - 0.20f);
        acc2 += ptx::exp2_sfu(xk - 0.40f);
        acc3 += ptx::exp2_sfu(xk - 0.60f);
        acc4 = ptx::exp2_poly_fma_acc(xk - 0.80f, acc4);
        xk -= 0.00390625f;
    }
    out[i] = ((acc0 + acc1) + (acc2 + acc3)) + acc4;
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
