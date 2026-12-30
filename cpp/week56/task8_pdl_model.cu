// Task 8 (local runnable model): two-stage RMSNorm -> GEMM pipeline matching task8_b300_pdl.cu.
#include <cuda/launch>

#include "tasks.hpp"

namespace w56 {

namespace {

__global__ void rmsnorm_stage_kernel(int d, float eps, span<const float> x, span<const float> gamma,
                                     span<float> norm_out) {
    const int row = static_cast<int>(blockIdx.x);
    const int tid = static_cast<int>(threadIdx.x);
    float sum_sq = 0.0f;
    for (int col = tid; col < d; col += static_cast<int>(blockDim.x)) {
        const float v = x[static_cast<std::size_t>(row) * d + col];
        sum_sq = fmaf(v, v, sum_sq);
    }
    for (int off = 16; off > 0; off >>= 1) {
        sum_sq += __shfl_xor_sync(0xffffffffu, sum_sq, off);
    }
    __shared__ float warp_sums[4];
    if ((tid & 31) == 0) warp_sums[tid >> 5] = sum_sq;
    __syncthreads();
    if (tid == 0) {
        float total = 0.0f;
        const int nw = static_cast<int>(blockDim.x) >> 5;
        for (int w = 0; w < nw; ++w) total += warp_sums[w];
        warp_sums[0] = rsqrtf(total / static_cast<float>(d) + eps);
    }
    __syncthreads();
    const float inv_rms = warp_sums[0];
    for (int col = tid; col < d; col += static_cast<int>(blockDim.x)) {
        norm_out[static_cast<std::size_t>(row) * d + col] =
            x[static_cast<std::size_t>(row) * d + col] * inv_rms * gamma[col];
    }
}

__global__ void gemm_stage_kernel(Shape shape, span<const float> norm_in, span<const float> w_t, span<float> out) {
    __shared__ float a_sh[16][16];
    __shared__ float b_sh[16][16];
    const int tx = static_cast<int>(threadIdx.x);
    const int ty = static_cast<int>(threadIdx.y);
    const int row = static_cast<int>(blockIdx.y) * 16 + ty;
    const int col = static_cast<int>(blockIdx.x) * 16 + tx;

    float acc = 0.0f;
    for (int k0 = 0; k0 < shape.k; k0 += 16) {
        a_sh[ty][tx] = (row < shape.m && k0 + tx < shape.k) ? norm_in[row * shape.k + k0 + tx] : 0.0f;
        b_sh[ty][tx] = (col < shape.n && k0 + ty < shape.k) ? w_t[col * shape.k + k0 + ty] : 0.0f;
        __syncthreads();
#pragma unroll
        for (int e = 0; e < 16; ++e) {
            acc = fmaf(a_sh[ty][e], b_sh[e][tx], acc);
        }
        __syncthreads();
    }
    if (row < shape.m && col < shape.n) {
        out[row * shape.n + col] = acc;
    }
}

}  // namespace

void pdl_rmsnorm_gemm_model(cuda::stream_ref stream, Shape shape, span<const float> x, span<const float> gamma,
                            span<const float> w_t, float eps, span<float> norm_scratch, span<float> out) {
    const auto norm_cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(shape.m));
    cuda::launch(stream, norm_cfg, rmsnorm_stage_kernel, shape.k, eps, x, gamma, norm_scratch);

    const auto gemm_cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3((shape.n + 15) / 16, (shape.m + 15) / 16)));
    cuda::launch(stream, gemm_cfg, gemm_stage_kernel, shape, span<const float>(norm_scratch), w_t, out);
}

}  // namespace w56
