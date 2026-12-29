// Simple baseline implementations for Week 56 benchmarks.
#include <cuda/launch>

#include "tasks.hpp"

namespace w56::baseline {

namespace {

constexpr int kChunk = 128;

// Synchronous single-buffer shared-memory pipeline with two __syncthreads() per chunk.
__global__ void ring_baseline_kernel(span<const float> in, span<float> out, int chunks_per_cta) {
    __shared__ float buf[kChunk];
    const int tid = static_cast<int>(threadIdx.x);
    const int total_chunks = static_cast<int>(in.size()) / kChunk;
    const int start_chunk = static_cast<int>(blockIdx.x) * chunks_per_cta;
    const int end_chunk = min(start_chunk + chunks_per_cta, total_chunks);

    for (int c = start_chunk; c < end_chunk; ++c) {
        buf[tid] = in[c * kChunk + tid];
        __syncthreads();
        const float x = buf[tid];
        float y = x;
#pragma unroll
        for (int iter = 0; iter < 24; ++iter) {
            y = fmaf(fmaf(fmaf(0.125f, y, -0.25f), y, 0.5f), y, 0.25f);
        }
        out[c * kChunk + tid] = y;
        __syncthreads();
    }
}

__global__ void naive_gemm_kernel(Shape shape, span<const half> a, span<const half> b, span<float> c) {
    const int col = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    const int row = static_cast<int>(blockIdx.y * blockDim.y + threadIdx.y);
    if (row >= shape.m || col >= shape.n) return;
    float acc = 0.0f;
    for (int k = 0; k < shape.k; ++k) {
        acc = fmaf(__half2float(a[row * shape.k + k]), __half2float(b[k * shape.n + col]), acc);
    }
    c[row * shape.n + col] = acc;
}

__global__ void naive_nvfp4_kernel(Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c) {
    const int col = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    const int row = static_cast<int>(blockIdx.y * blockDim.y + threadIdx.y);
    if (row >= shape.m || col >= shape.n) return;
    const int half_k = shape.k / 2;
    const int blocks_k = shape.k / 16;
    const float global_scale = a.tensor_scale * b_t.tensor_scale;
    float sum = 0.0f;
    for (int blk = 0; blk < blocks_k; ++blk) {
        const float sa = decode_ue4m3(a.scales[row * blocks_k + blk]);
        const float sb = decode_ue4m3(b_t.scales[col * blocks_k + blk]);
        float partial = 0.0f;
        const int byte_base = blk * 8;
        for (int bi = 0; bi < 8; ++bi) {
            const std::uint8_t pa = a.packed[row * half_k + byte_base + bi];
            const std::uint8_t pb = b_t.packed[col * half_k + byte_base + bi];
            partial = fmaf(decode_e2m1(pa & 0x0Fu), decode_e2m1(pb & 0x0Fu), partial);
            partial = fmaf(decode_e2m1(pa >> 4), decode_e2m1(pb >> 4), partial);
        }
        sum = fmaf(partial, sa * sb * global_scale, sum);
    }
    c[row * shape.n + col] = sum;
}

__global__ void naive_deepgemm_kernel(Shape shape, FineScaledInt8 a, FineScaledInt8 b_t, span<float> c) {
    const int col = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    const int row = static_cast<int>(blockIdx.y * blockDim.y + threadIdx.y);
    if (row >= shape.m || col >= shape.n) return;
    const int k_blocks = shape.k / 64;
    const int n_block = col / 64;
    float acc = 0.0f;
    for (int kb = 0; kb < k_blocks; ++kb) {
        int part = 0;
        const int k0 = kb * 64;
        for (int e = 0; e < 64; ++e) {
            part += static_cast<int>(a.data[row * shape.k + k0 + e]) *
                    static_cast<int>(b_t.data[col * shape.k + k0 + e]);
        }
        const float scale = a.scales[row * k_blocks + kb] * b_t.scales[n_block * k_blocks + kb];
        acc = fmaf(static_cast<float>(part), scale, acc);
    }
    c[row * shape.n + col] = acc;
}

}  // namespace

void ring_transform(cuda::stream_ref stream, span<const float> in, span<float> out) {
    const int total_chunks = static_cast<int>(in.size()) / kChunk;
    const int chunks_per_cta = 32;
    const int grid = (total_chunks + chunks_per_cta - 1) / chunks_per_cta;
    const auto cfg = cuda::make_config(cuda::block_dims<kChunk>(), cuda::grid_dims(grid));
    cuda::launch(stream, cfg, ring_baseline_kernel, in, out, chunks_per_cta);
}

void warp_spec_gemm(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) {
    const auto cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3((shape.n + 15) / 16, (shape.m + 15) / 16)));
    cuda::launch(stream, cfg, naive_gemm_kernel, shape, a, b, c);
}

void matmul_nvfp4(cuda::stream_ref stream, Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c) {
    const auto cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3((shape.n + 15) / 16, (shape.m + 15) / 16)));
    cuda::launch(stream, cfg, naive_nvfp4_kernel, shape, a, b_t, c);
}

void deepgemm_block_scaled(cuda::stream_ref stream, Shape shape, FineScaledInt8 a, FineScaledInt8 b_t, span<float> c) {
    const auto cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3((shape.n + 15) / 16, (shape.m + 15) / 16)));
    cuda::launch(stream, cfg, naive_deepgemm_kernel, shape, a, b_t, c);
}

}  // namespace w56::baseline
