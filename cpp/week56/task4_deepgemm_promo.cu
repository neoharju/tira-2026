// Task 4: DeepGEMM-style fine-grained block-scaled INT8 GEMM with periodic FP32 promotion.
// Computes C = A * B^T where A has 1x64 group scales and B^T has 64x64 tile scales.
// Uses Tensor Core mma.sync.aligned.m8n8k16.s8 (4 steps per K=64 block), then promotes the
// exact INT32 accumulators into FP32 on CUDA cores with the combined fine-grained scale.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w56 {

namespace {

constexpr int kBM = 64;
constexpr int kBN = 64;
constexpr int kBK = 64;  // Promotion interval along K (4 x m8n8k16 instructions)

// XOR swizzle across 4 chunks of 16 bytes (64 bytes per row) to eliminate bank conflicts.
__device__ __forceinline__ int swizzle64_chunk(int row, int chunk) {
    return (chunk ^ ((row >> 1) & 3)) * 16;
}

__global__ void deepgemm_promo_kernel(Shape shape, FineScaledInt8 a, FineScaledInt8 b_t, span<float> c) {
    __shared__ alignas(16) std::int8_t a_sh[kBM][kBK];
    __shared__ alignas(16) std::int8_t b_sh[kBN][kBK];
    __shared__ float a_sc_sh[kBM];

    const int tid = static_cast<int>(threadIdx.x);  // 128 threads = 4 warps
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * kBM;
    const int bn = static_cast<int>(blockIdx.x) * kBN;
    const int warp_m = (warp >> 1) * 32;
    const int warp_n = (warp & 1) * 32;
    const int k_blocks = shape.k / kBK;
    const int n_block = static_cast<int>(blockIdx.x);

    // Each warp owns a 32x32 output tile = 4x4 grid of 8x8 MMA fragments (2 floats per lane per fragment).
    float fp32_acc[4][4][2] = {};

    for (int kb = 0; kb < k_blocks; ++kb) {
        const int k0 = kb * kBK;
        // 64 rows x 4 chunks of 16 bytes = 256 uint4 copies -> 2 per thread for A, 2 for B_t.
#pragma unroll
        for (int i = 0; i < 2; ++i) {
            const int idx = tid + i * 128;
            const int r = idx >> 2;
            const int ch = idx & 3;
            *reinterpret_cast<uint4*>(&a_sh[r][swizzle64_chunk(r, ch)]) =
                *reinterpret_cast<const uint4*>(&a.data[(bm + r) * shape.k + k0 + ch * 16]);
            *reinterpret_cast<uint4*>(&b_sh[r][swizzle64_chunk(r, ch)]) =
                *reinterpret_cast<const uint4*>(&b_t.data[(bn + r) * shape.k + k0 + ch * 16]);
        }
        if (tid < kBM) {
            a_sc_sh[tid] = a.scales[(bm + tid) * k_blocks + kb];
        }
        __syncthreads();

        // Accumulate 4 x 16 = 64 INT8 K-steps into exact INT32 fragments.
        int i32_acc[4][4][2] = {};
#pragma unroll
        for (int ks = 0; ks < 4; ++ks) {
            std::uint32_t a_frag[4];
            std::uint32_t b_frag[4];
            const int a_row = warp_m + lane;
            const int b_row = warp_n + lane;
            ptx::ldmatrix_x4(a_frag, &a_sh[a_row][swizzle64_chunk(a_row, ks)]);
            ptx::ldmatrix_x4(b_frag, &b_sh[b_row][swizzle64_chunk(b_row, ks)]);

#pragma unroll
            for (int p = 0; p < 4; ++p) {
#pragma unroll
                for (int q = 0; q < 4; ++q) {
                    ptx::mma_8x8x16_s8(i32_acc[p][q], a_frag[p], b_frag[q]);
                }
            }
        }

        // Periodic FP32 accumulator promotion (DeepGEMM 1x64 * 64x64 scaling).
        const float sb = b_t.scales[n_block * k_blocks + kb];
#pragma unroll
        for (int p = 0; p < 4; ++p) {
            const float scale = a_sc_sh[warp_m + 8 * p + (lane >> 2)] * sb;
#pragma unroll
            for (int q = 0; q < 4; ++q) {
                fp32_acc[p][q][0] = fmaf(static_cast<float>(i32_acc[p][q][0]), scale, fp32_acc[p][q][0]);
                fp32_acc[p][q][1] = fmaf(static_cast<float>(i32_acc[p][q][1]), scale, fp32_acc[p][q][1]);
            }
        }
        __syncthreads();
    }

#pragma unroll
    for (int p = 0; p < 4; ++p) {
#pragma unroll
        for (int q = 0; q < 4; ++q) {
            const int row = bm + warp_m + 8 * p + (lane >> 2);
            const int col = bn + warp_n + 8 * q + (lane & 3) * 2;
            *reinterpret_cast<float2*>(&c[row * shape.n + col]) = {fp32_acc[p][q][0], fp32_acc[p][q][1]};
        }
    }
}

}  // namespace

void deepgemm_block_scaled(cuda::stream_ref stream, Shape shape, FineScaledInt8 a, FineScaledInt8 b_t, span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(shape.n / kBN, shape.m / kBM)));
    cuda::launch(stream, cfg, deepgemm_promo_kernel, shape, a, b_t, c);
}

}  // namespace w56
