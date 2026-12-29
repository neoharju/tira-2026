// Task 4: DeepGEMM-style fine-grained block-scaled INT8 GEMM with periodic FP32 promotion.
// Computes C = A * B^T where A has 1x64 group scales and B^T has 64x64 tile scales.
// Uses double-buffered XOR-swizzled shared memory (cp.async.cg on sm_80+, register-prefetched
// 128-bit loads on sm_75) to overlap next-K-block DRAM fetches with Tensor Core mma.m8n8k16.s8
// and periodic FP32 accumulator promotion (1 __syncthreads() per K=64 block instead of 2).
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

__global__ __launch_bounds__(128, 3) void deepgemm_promo_kernel(Shape shape, FineScaledInt8 a, FineScaledInt8 b_t,
                                                                span<float> c) {
    __shared__ alignas(16) std::int8_t a_sh[2][kBM][kBK];
    __shared__ alignas(16) std::int8_t b_sh[2][kBN][kBK];
    __shared__ float a_sc_sh[2][kBM];

    const int tid = static_cast<int>(threadIdx.x);  // 128 threads = 4 warps
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * kBM;
    const int bn = static_cast<int>(blockIdx.x) * kBN;
    const int warp_m = (warp >> 1) * 32;
    const int warp_n = (warp & 1) * 32;
    const int k_blocks = shape.k / kBK;
    const int n_block = static_cast<int>(blockIdx.x);

    const int r0 = tid >> 2, ch0 = tid & 3;
    const int r1 = (tid + 128) >> 2, ch1 = (tid + 128) & 3;
    const int sw0 = swizzle64_chunk(r0, ch0);
    const int sw1 = swizzle64_chunk(r1, ch1);
    const int a_row_ld = warp_m + lane;
    const int b_row_ld = warp_n + lane;

    // Prologue: load K-block 0 into buffer 0.
    *reinterpret_cast<uint4*>(&a_sh[0][r0][sw0]) =
        *reinterpret_cast<const uint4*>(&a.data[(bm + r0) * shape.k + ch0 * 16]);
    *reinterpret_cast<uint4*>(&a_sh[0][r1][sw1]) =
        *reinterpret_cast<const uint4*>(&a.data[(bm + r1) * shape.k + ch1 * 16]);
    *reinterpret_cast<uint4*>(&b_sh[0][r0][sw0]) =
        *reinterpret_cast<const uint4*>(&b_t.data[(bn + r0) * shape.k + ch0 * 16]);
    *reinterpret_cast<uint4*>(&b_sh[0][r1][sw1]) =
        *reinterpret_cast<const uint4*>(&b_t.data[(bn + r1) * shape.k + ch1 * 16]);
    if (tid < kBM) a_sc_sh[0][tid] = a.scales[(bm + tid) * k_blocks];
    __syncthreads();

    float fp32_acc[4][4][2] = {};

    for (int kb = 0; kb < k_blocks; ++kb) {
        const int cur = kb & 1;
        const int nxt = cur ^ 1;

        // Overlap next K-block's global 128-bit fetches with current K-block's MMA + FP32 promotion!
#if !defined(__CUDA_ARCH__) || __CUDA_ARCH__ < 800
        uint4 pa0{}, pa1{}, pb0{}, pb1{};
        float psc = 0.0f;
#endif
        const bool has_nxt = (kb + 1 < k_blocks);
        if (has_nxt) {
            const int k_nxt = (kb + 1) * kBK;
#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
            ptx::cp_async_cg_16(&a_sh[nxt][r0][sw0], &a.data[(bm + r0) * shape.k + k_nxt + ch0 * 16]);
            ptx::cp_async_cg_16(&a_sh[nxt][r1][sw1], &a.data[(bm + r1) * shape.k + k_nxt + ch1 * 16]);
            ptx::cp_async_cg_16(&b_sh[nxt][r0][sw0], &b_t.data[(bn + r0) * shape.k + k_nxt + ch0 * 16]);
            ptx::cp_async_cg_16(&b_sh[nxt][r1][sw1], &b_t.data[(bn + r1) * shape.k + k_nxt + ch1 * 16]);
            asm volatile("cp.async.commit_group;" ::: "memory");
            if (tid < kBM) a_sc_sh[nxt][tid] = a.scales[(bm + tid) * k_blocks + kb + 1];
#else
            pa0 = *reinterpret_cast<const uint4*>(&a.data[(bm + r0) * shape.k + k_nxt + ch0 * 16]);
            pa1 = *reinterpret_cast<const uint4*>(&a.data[(bm + r1) * shape.k + k_nxt + ch1 * 16]);
            pb0 = *reinterpret_cast<const uint4*>(&b_t.data[(bn + r0) * shape.k + k_nxt + ch0 * 16]);
            pb1 = *reinterpret_cast<const uint4*>(&b_t.data[(bn + r1) * shape.k + k_nxt + ch1 * 16]);
            if (tid < kBM) psc = a.scales[(bm + tid) * k_blocks + kb + 1];
#endif
        }

        // Accumulate 4 x 16 = 64 INT8 K-steps into exact INT32 fragments.
        int i32_acc[4][4][2] = {};
#pragma unroll
        for (int ks = 0; ks < 4; ++ks) {
            std::uint32_t a_frag[4];
            std::uint32_t b_frag[4];
            ptx::ldmatrix_x4(a_frag, &a_sh[cur][a_row_ld][swizzle64_chunk(a_row_ld, ks)]);
            ptx::ldmatrix_x4(b_frag, &b_sh[cur][b_row_ld][swizzle64_chunk(b_row_ld, ks)]);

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
            const float scale = a_sc_sh[cur][warp_m + 8 * p + (lane >> 2)] * sb;
#pragma unroll
            for (int q = 0; q < 4; ++q) {
                fp32_acc[p][q][0] = fmaf(static_cast<float>(i32_acc[p][q][0]), scale, fp32_acc[p][q][0]);
                fp32_acc[p][q][1] = fmaf(static_cast<float>(i32_acc[p][q][1]), scale, fp32_acc[p][q][1]);
            }
        }

        if (has_nxt) {
#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
            asm volatile("cp.async.wait_group 0;" ::: "memory");
#else
            *reinterpret_cast<uint4*>(&a_sh[nxt][r0][sw0]) = pa0;
            *reinterpret_cast<uint4*>(&a_sh[nxt][r1][sw1]) = pa1;
            *reinterpret_cast<uint4*>(&b_sh[nxt][r0][sw0]) = pb0;
            *reinterpret_cast<uint4*>(&b_sh[nxt][r1][sw1]) = pb1;
            if (tid < kBM) a_sc_sh[nxt][tid] = psc;
#endif
            __syncthreads();
        }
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
    static bool carveout_set = [] {
        cudaFuncSetAttribute(deepgemm_promo_kernel, cudaFuncAttributePreferredSharedMemoryCarveout, 100);
        return true;
    }();
    (void)carveout_set;
    const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(shape.n / kBN, shape.m / kBM)));
    cuda::launch(stream, cfg, deepgemm_promo_kernel, shape, a, b_t, c);
}

}  // namespace w56
