// Honest GPU baselines for Week 56 benchmarks (shared-memory tiled CUDA-core & dp4a baselines).
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w56::baseline {

namespace {

constexpr int kChunk = 128;

// Task 1 baseline: synchronous single-buffer shared-memory pipeline with two __syncthreads() per chunk.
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
        for (int iter = 0; iter < 6; ++iter) {
            y = fmaf(fmaf(fmaf(0.125f, y, -0.25f), y, 0.5f), y, 0.25f);
        }
        out[c * kChunk + tid] = y;
        __syncthreads();
    }
}

// Task 2 baseline: honest 32x32 shared-memory tiled CUDA-core FP16->FP32 GEMM (no Tensor Cores / no warp-spec).
__global__ void tiled_cuda_gemm_kernel(Shape shape, span<const half> a, span<const half> b, span<float> c) {
    constexpr int T = 32;
    __shared__ float sa[T][T + 1];
    __shared__ float sb[T][T + 1];
    const int tx = static_cast<int>(threadIdx.x);  // 0..15 -> 2 cols
    const int ty = static_cast<int>(threadIdx.y);  // 0..15 -> 2 rows
    const int bm = static_cast<int>(blockIdx.y) * T;
    const int bn = static_cast<int>(blockIdx.x) * T;
    const int r0 = ty * 2, r1 = r0 + 1;
    const int c0 = tx * 2, c1 = c0 + 1;

    float acc00 = 0.0f, acc01 = 0.0f, acc10 = 0.0f, acc11 = 0.0f;
    for (int k0 = 0; k0 < shape.k; k0 += T) {
        sa[r0][c0] = __half2float(a[(bm + r0) * shape.k + k0 + c0]);
        sa[r0][c1] = __half2float(a[(bm + r0) * shape.k + k0 + c1]);
        sa[r1][c0] = __half2float(a[(bm + r1) * shape.k + k0 + c0]);
        sa[r1][c1] = __half2float(a[(bm + r1) * shape.k + k0 + c1]);

        sb[r0][c0] = __half2float(b[(k0 + r0) * shape.n + bn + c0]);
        sb[r0][c1] = __half2float(b[(k0 + r0) * shape.n + bn + c1]);
        sb[r1][c0] = __half2float(b[(k0 + r1) * shape.n + bn + c0]);
        sb[r1][c1] = __half2float(b[(k0 + r1) * shape.n + bn + c1]);
        __syncthreads();
#pragma unroll
        for (int e = 0; e < T; ++e) {
            const float a0 = sa[r0][e], a1 = sa[r1][e];
            const float b0 = sb[e][c0], b1 = sb[e][c1];
            acc00 = fmaf(a0, b0, acc00);
            acc01 = fmaf(a0, b1, acc01);
            acc10 = fmaf(a1, b0, acc10);
            acc11 = fmaf(a1, b1, acc11);
        }
        __syncthreads();
    }
    c[(bm + r0) * shape.n + bn + c0] = acc00;
    c[(bm + r0) * shape.n + bn + c1] = acc01;
    c[(bm + r1) * shape.n + bn + c0] = acc10;
    c[(bm + r1) * shape.n + bn + c1] = acc11;
}

// Task 3 baseline: honest 32x32 shared-memory tiled dp4a CUDA-core NVFP4 matmul (no Tensor Cores).
__global__ void tiled_dp4a_nvfp4_kernel(Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c) {
    constexpr int T = 32;
    constexpr int kWordsK = 4;  // 32 FP4 elements = 4 uint32 words
    __shared__ std::uint32_t a_sh[T][kWordsK];
    __shared__ std::uint32_t b_sh[T][kWordsK];
    __shared__ float a_sc_sh[T][2];
    __shared__ float b_sc_sh[T][2];

    const int tx = static_cast<int>(threadIdx.x);
    const int ty = static_cast<int>(threadIdx.y);
    const int tid = ty * 16 + tx;
    const int bm = static_cast<int>(blockIdx.y) * T;
    const int bn = static_cast<int>(blockIdx.x) * T;
    const int words_k = shape.k / 8;
    const int blocks_k = shape.k / 16;
    const float g = 0.25f * a.tensor_scale * b_t.tensor_scale;

    float acc00 = 0.0f, acc01 = 0.0f, acc10 = 0.0f, acc11 = 0.0f;
    const int r0 = ty * 2, r1 = r0 + 1;
    const int c0 = tx * 2, c1 = c0 + 1;

    for (int t = 0; t < shape.k / 32; ++t) {
        if (tid < T * kWordsK) {
            const int r = tid / kWordsK, w = tid % kWordsK;
            a_sh[r][w] = reinterpret_cast<const std::uint32_t*>(a.packed.data())[(bm + r) * words_k + t * 4 + w];
            b_sh[r][w] = reinterpret_cast<const std::uint32_t*>(b_t.packed.data())[(bn + r) * words_k + t * 4 + w];
        }
        if (tid < T * 2) {
            const int r = tid >> 1, s = tid & 1;
            a_sc_sh[r][s] = decode_ue4m3(a.scales[(bm + r) * blocks_k + t * 2 + s]) * g;
            b_sc_sh[r][s] = decode_ue4m3(b_t.scales[(bn + r) * blocks_k + t * 2 + s]);
        }
        __syncthreads();

#pragma unroll
        for (int sb = 0; sb < 2; ++sb) {
            int d00 = 0, d01 = 0, d10 = 0, d11 = 0;
#pragma unroll
            for (int w = 0; w < 2; ++w) {
                const std::uint32_t aw0 = a_sh[r0][sb * 2 + w], aw1 = a_sh[r1][sb * 2 + w];
                const std::uint32_t bw0 = b_sh[c0][sb * 2 + w], bw1 = b_sh[c1][sb * 2 + w];
                const std::uint32_t a0l = ptx::unpack_e2m1x4_s8x4(aw0), a0h = ptx::unpack_e2m1x4_s8x4(aw0 >> 16);
                const std::uint32_t a1l = ptx::unpack_e2m1x4_s8x4(aw1), a1h = ptx::unpack_e2m1x4_s8x4(aw1 >> 16);
                const std::uint32_t b0l = ptx::unpack_e2m1x4_s8x4(bw0), b0h = ptx::unpack_e2m1x4_s8x4(bw0 >> 16);
                const std::uint32_t b1l = ptx::unpack_e2m1x4_s8x4(bw1), b1h = ptx::unpack_e2m1x4_s8x4(bw1 >> 16);
                d00 = ptx::dp4a_s8(a0l, b0l, d00); d00 = ptx::dp4a_s8(a0h, b0h, d00);
                d01 = ptx::dp4a_s8(a0l, b1l, d01); d01 = ptx::dp4a_s8(a0h, b1h, d01);
                d10 = ptx::dp4a_s8(a1l, b0l, d10); d10 = ptx::dp4a_s8(a1h, b0h, d10);
                d11 = ptx::dp4a_s8(a1l, b1l, d11); d11 = ptx::dp4a_s8(a1h, b1h, d11);
            }
            const float sa0 = a_sc_sh[r0][sb], sa1 = a_sc_sh[r1][sb];
            const float sb0 = b_sc_sh[c0][sb], sb1 = b_sc_sh[c1][sb];
            acc00 = fmaf(static_cast<float>(d00), sa0 * sb0, acc00);
            acc01 = fmaf(static_cast<float>(d01), sa0 * sb1, acc01);
            acc10 = fmaf(static_cast<float>(d10), sa1 * sb0, acc10);
            acc11 = fmaf(static_cast<float>(d11), sa1 * sb1, acc11);
        }
        __syncthreads();
    }
    c[(bm + r0) * shape.n + bn + c0] = acc00;
    c[(bm + r0) * shape.n + bn + c1] = acc01;
    c[(bm + r1) * shape.n + bn + c0] = acc10;
    c[(bm + r1) * shape.n + bn + c1] = acc11;
}

// Task 4 baseline: honest 32x32 shared-memory tiled dp4a CUDA-core block-scaled INT8 GEMM (no Tensor Cores).
__global__ void tiled_dp4a_deepgemm_kernel(Shape shape, FineScaledInt8 a, FineScaledInt8 b_t, span<float> c) {
    constexpr int T = 32;
    constexpr int kWordsK = 16;  // 64 int8 = 16 uint32 words
    __shared__ std::uint32_t a_sh[T][kWordsK + 1];
    __shared__ std::uint32_t b_sh[T][kWordsK + 1];

    const int tx = static_cast<int>(threadIdx.x);  // 0..15 -> 2 cols
    const int ty = static_cast<int>(threadIdx.y);  // 0..15 -> 2 rows
    const int tid = ty * 16 + tx;
    const int bm = static_cast<int>(blockIdx.y) * T;
    const int bn = static_cast<int>(blockIdx.x) * T;
    const int k_blocks = shape.k / 64;
    const int words_k = shape.k / 4;
    const auto* a_u32 = reinterpret_cast<const std::uint32_t*>(a.data.data());
    const auto* b_u32 = reinterpret_cast<const std::uint32_t*>(b_t.data.data());

    const int r0 = ty * 2, r1 = r0 + 1;
    const int c0 = tx * 2, c1 = c0 + 1;
    const int n_block = (bn + c0) / 64;

    float acc00 = 0.0f, acc01 = 0.0f, acc10 = 0.0f, acc11 = 0.0f;
    for (int kb = 0; kb < k_blocks; ++kb) {
        // 256 threads load 32*16 = 512 uint32 words (2 per thread) for A and B_t.
#pragma unroll
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 256;
            const int r = idx >> 4;
            const int w = idx & 15;
            a_sh[r][w] = a_u32[(bm + r) * words_k + kb * 16 + w];
            b_sh[r][w] = b_u32[(bn + r) * words_k + kb * 16 + w];
        }
        __syncthreads();

        int d00 = 0, d01 = 0, d10 = 0, d11 = 0;
#pragma unroll
        for (int w = 0; w < 16; ++w) {
            const std::uint32_t a0 = a_sh[r0][w], a1 = a_sh[r1][w];
            const std::uint32_t b0 = b_sh[c0][w], b1 = b_sh[c1][w];
            d00 = ptx::dp4a_s8(a0, b0, d00);
            d01 = ptx::dp4a_s8(a0, b1, d01);
            d10 = ptx::dp4a_s8(a1, b0, d10);
            d11 = ptx::dp4a_s8(a1, b1, d11);
        }
        const float sb = b_t.scales[n_block * k_blocks + kb];
        const float s0 = a.scales[(bm + r0) * k_blocks + kb] * sb;
        const float s1 = a.scales[(bm + r1) * k_blocks + kb] * sb;
        acc00 = fmaf(static_cast<float>(d00), s0, acc00);
        acc01 = fmaf(static_cast<float>(d01), s0, acc01);
        acc10 = fmaf(static_cast<float>(d10), s1, acc10);
        acc11 = fmaf(static_cast<float>(d11), s1, acc11);
        __syncthreads();
    }
    c[(bm + r0) * shape.n + bn + c0] = acc00;
    c[(bm + r0) * shape.n + bn + c1] = acc01;
    c[(bm + r1) * shape.n + bn + c0] = acc10;
    c[(bm + r1) * shape.n + bn + c1] = acc11;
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
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
    cuda::launch(stream, cfg, tiled_cuda_gemm_kernel, shape, a, b, c);
}

void matmul_nvfp4(cuda::stream_ref stream, Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c) {
    const auto cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
    cuda::launch(stream, cfg, tiled_dp4a_nvfp4_kernel, shape, a, b_t, c);
}

void deepgemm_block_scaled(cuda::stream_ref stream, Shape shape, FineScaledInt8 a, FineScaledInt8 b_t, span<float> c) {
    const auto cfg = cuda::make_config(
        cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
    cuda::launch(stream, cfg, tiled_dp4a_deepgemm_kernel, shape, a, b_t, c);
}

}  // namespace w56::baseline
