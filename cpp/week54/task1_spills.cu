// Task 1: SASS spill forensics — eliminating STL/LDL spills via live-range splitting & streaming.
#include <cuda/launch>

#include "tasks.hpp"

namespace w54 {

namespace {

// Live-range split: instead of keeping all 32 row elements live simultaneously in registers
// (which spills under __launch_bounds__(256, 4)), pass 1 streams float4s to compute (mean, inv_std),
// and pass 2 streams float4s again to project directly into 8 register accumulators (~32 regs, 0 spills).
__global__ __launch_bounds__(256, 4) void no_spill_kernel(int rows, span<const float> in,
                                                          span<const float> weights,
                                                          span<const float> bias,
                                                          span<float> out) {
    const int r = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (r >= rows) return;

    const float4* __restrict__ row4 = reinterpret_cast<const float4*>(in.data() + static_cast<std::size_t>(r) * 32);

    // Pass 1: one-pass E[x] and E[x^2] via Welford / shifted-variance or two-sum streaming (0 array live).
    float sum = 0.0f;
#pragma unroll
    for (int g = 0; g < 8; ++g) {
        const float4 v = row4[g];
        sum += (v.x + v.y) + (v.z + v.w);
    }
    const float mean = sum * (1.0f / 32.0f);

    float var = 0.0f;
#pragma unroll
    for (int g = 0; g < 8; ++g) {
        const float4 v = row4[g];
        const float dx = v.x - mean, dy = v.y - mean, dz = v.z - mean, dw = v.w - mean;
        var = fmaf(dx, dx, var);
        var = fmaf(dy, dy, var);
        var = fmaf(dz, dz, var);
        var = fmaf(dw, dw, var);
    }
    const float inv_std = rsqrtf(var * (1.0f / 32.0f) + 1e-5f);

    // Pass 2: stream 4 elements at a time, normalize on the fly, accumulate into 8 registers.
    float acc0 = bias[0], acc1 = bias[1], acc2 = bias[2], acc3 = bias[3];
    float acc4 = bias[4], acc5 = bias[5], acc6 = bias[6], acc7 = bias[7];

    const float4* __restrict__ w4 = reinterpret_cast<const float4*>(weights.data());
#pragma unroll
    for (int g = 0; g < 8; ++g) {
        const float4 v = row4[g];
        const float xs[4] = {(v.x - mean) * inv_std, (v.y - mean) * inv_std, (v.z - mean) * inv_std,
                             (v.w - mean) * inv_std};
#pragma unroll
        for (int s = 0; s < 4; ++s) {
            const int j = g * 4 + s;
            const float x = xs[s];
            const float4 wa = w4[j * 2 + 0];
            const float4 wb = w4[j * 2 + 1];
            acc0 = fmaf(x, wa.x, acc0);
            acc1 = fmaf(x, wa.y, acc1);
            acc2 = fmaf(x, wa.z, acc2);
            acc3 = fmaf(x, wa.w, acc3);
            acc4 = fmaf(x, wb.x, acc4);
            acc5 = fmaf(x, wb.y, acc5);
            acc6 = fmaf(x, wb.z, acc6);
            acc7 = fmaf(x, wb.w, acc7);
        }
    }

    float4* __restrict__ out4 = reinterpret_cast<float4*>(out.data() + static_cast<std::size_t>(r) * 8);
    out4[0] = float4{acc0, acc1, acc2, acc3};
    out4[1] = float4{acc4, acc5, acc6, acc7};
}

}  // namespace

void no_spill_transform(cuda::stream_ref stream, int rows, span<const float> in, span<const float> weights,
                        span<const float> bias, span<float> out) {
    cuda::launch(stream, cuda::distribute<256>(rows), no_spill_kernel, rows, in, weights, bias, out);
}

}  // namespace w54
