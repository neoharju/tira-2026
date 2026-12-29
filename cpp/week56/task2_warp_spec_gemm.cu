// Task 2: Warp-specialized producer-consumer GEMM.
// Warp 0 (producer) streams 64x16 A tiles and 16x64 B tiles into XOR-swizzled shared memory
// stages using cp.async + mbarrier (sm_80+) or disjoint double-buffered uint4 copies (sm_75).
// Warps 1..4 (consumers) execute ldmatrix.x4 + mma.sync.aligned.m16n8k8 over their 32x32 tiles.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w56 {

namespace {

constexpr int kBM = 64;
constexpr int kBN = 64;
constexpr int kBK = 16;
constexpr int kStages = 2;
constexpr int kBlockThreads = 160;  // 1 producer warp + 4 consumer warps

__device__ __forceinline__ int swizzle_a_col(int row, int k_chunk) {
    return (k_chunk ^ ((row >> 2) & 1)) * 8;
}

__device__ __forceinline__ int swizzle_b_col(int k_row, int n_chunk) {
    return (n_chunk ^ (k_row & 7)) * 8;
}

__device__ __forceinline__ void load_stage_producer(int lane, int bm, int bn, int k_base, Shape shape,
                                                    span<const half> a, span<const half> b,
                                                    half (&a_stage)[kBM][kBK], half (&b_stage)[kBK][kBN]) {
#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
    // 64 rows x 2 chunks of 8 halves = 128 chunks -> 4 cp.async per lane.
#pragma unroll
    for (int i = 0; i < 4; ++i) {
        const int idx = lane + i * 32;
        const int r = idx >> 1;
        const int kc = idx & 1;
        ptx::cp_async_cg_16(&a_stage[r][swizzle_a_col(r, kc)], &a[(bm + r) * shape.k + k_base + kc * 8]);
    }
    // 16 rows x 8 chunks of 8 halves = 128 chunks -> 4 cp.async per lane.
#pragma unroll
    for (int i = 0; i < 4; ++i) {
        const int idx = lane + i * 32;
        const int r = idx >> 3;
        const int nc = idx & 7;
        ptx::cp_async_cg_16(&b_stage[r][swizzle_b_col(r, nc)], &b[(k_base + r) * shape.n + bn + nc * 8]);
    }
#else
#pragma unroll
    for (int i = 0; i < 4; ++i) {
        const int idx = lane + i * 32;
        const int r = idx >> 1;
        const int kc = idx & 1;
        *reinterpret_cast<uint4*>(&a_stage[r][swizzle_a_col(r, kc)]) =
            *reinterpret_cast<const uint4*>(&a[(bm + r) * shape.k + k_base + kc * 8]);
    }
#pragma unroll
    for (int i = 0; i < 4; ++i) {
        const int idx = lane + i * 32;
        const int r = idx >> 3;
        const int nc = idx & 7;
        *reinterpret_cast<uint4*>(&b_stage[r][swizzle_b_col(r, nc)]) =
            *reinterpret_cast<const uint4*>(&b[(k_base + r) * shape.n + bn + nc * 8]);
    }
#endif
}

__device__ __forceinline__ void consume_stage(int cwarp, int lane, const half (&a_stage)[kBM][kBK],
                                              const half (&b_stage)[kBK][kBN], float (&acc)[2][4][4]) {
    const int warp_m = (cwarp >> 1) * 32;
    const int warp_n = (cwarp & 1) * 32;

#pragma unroll
    for (int ks = 0; ks < 2; ++ks) {
        std::uint32_t a_frag[4];
        std::uint32_t b_frag[4];
        const int a_row = warp_m + lane;
        ptx::ldmatrix_x4(a_frag, &a_stage[a_row][swizzle_a_col(a_row, ks)]);

        const int b_row = ks * 8 + (lane & 7);
        const int b_nc = (warp_n >> 3) + (lane >> 3);
        ptx::ldmatrix_x4_trans(b_frag, &b_stage[b_row][swizzle_b_col(b_row, b_nc)]);

#pragma unroll
        for (int p = 0; p < 2; ++p) {
#pragma unroll
            for (int q = 0; q < 4; ++q) {
                ptx::mma_16x8x8_f16(acc[p][q], {a_frag[p * 2], a_frag[p * 2 + 1]}, b_frag[q]);
            }
        }
    }
}

__global__ void warp_spec_gemm_kernel(Shape shape, span<const half> a, span<const half> b, span<float> c) {
    __shared__ alignas(16) half a_smem[kStages][kBM][kBK];
    __shared__ alignas(16) half b_smem[kStages][kBK][kBN];

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * kBM;
    const int bn = static_cast<int>(blockIdx.x) * kBN;
    const int num_k = shape.k / kBK;

#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
    __shared__ alignas(8) std::uint64_t full_mbar[kStages];
    __shared__ alignas(8) std::uint64_t empty_mbar[kStages];
    if (tid < kStages) {
        ptx::mbarrier_init(&full_mbar[tid], 32u);
        ptx::mbarrier_init(&empty_mbar[tid], 128u);
    }
    __syncthreads();

    if (warp == 0) {
        std::uint32_t empty_phase = 1u;
        for (int step = 0; step < num_k; ++step) {
            const int s = step & 1;
            ptx::mbarrier_wait_parity(&empty_mbar[s], empty_phase);
            load_stage_producer(lane, bm, bn, step * kBK, shape, a, b, a_smem[s], b_smem[s]);
            ptx::cp_async_mbarrier_arrive(&full_mbar[s]);
            if (s == 1) empty_phase ^= 1u;
        }
        return;
    }

    float acc[2][4][4] = {};
    const int cwarp = warp - 1;
    std::uint32_t full_phase = 0u;
    for (int step = 0; step < num_k; ++step) {
        const int s = step & 1;
        ptx::mbarrier_wait_parity(&full_mbar[s], full_phase);
        consume_stage(cwarp, lane, a_smem[s], b_smem[s], acc);
        ptx::mbarrier_arrive(&empty_mbar[s]);
        if (s == 1) full_phase ^= 1u;
    }
#else
    // sm_75 disjoint double-buffered warp specialization.
    if (warp == 0) {
        load_stage_producer(lane, bm, bn, 0, shape, a, b, a_smem[0], b_smem[0]);
    }
    __syncthreads();

    float acc[2][4][4] = {};
    const int cwarp = warp - 1;
    for (int step = 0; step < num_k; ++step) {
        const int cur = step & 1;
        const int nxt = cur ^ 1;
        if (warp == 0) {
            if (step + 1 < num_k) {
                load_stage_producer(lane, bm, bn, (step + 1) * kBK, shape, a, b, a_smem[nxt], b_smem[nxt]);
            }
        } else {
            consume_stage(cwarp, lane, a_smem[cur], b_smem[cur], acc);
        }
        __syncthreads();
    }
    if (warp == 0) return;
#endif

    const int warp_m = (cwarp >> 1) * 32;
    const int warp_n = (cwarp & 1) * 32;
#pragma unroll
    for (int p = 0; p < 2; ++p) {
#pragma unroll
        for (int q = 0; q < 4; ++q) {
            const int row = bm + warp_m + 16 * p + (lane >> 2);
            const int col = bn + warp_n + 8 * q + (lane & 3) * 2;
            *reinterpret_cast<float2*>(&c[row * shape.n + col]) = {acc[p][q][0], acc[p][q][1]};
            *reinterpret_cast<float2*>(&c[(row + 8) * shape.n + col]) = {acc[p][q][2], acc[p][q][3]};
        }
    }
}

}  // namespace

void warp_spec_gemm(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) {
    const auto cfg = cuda::make_config(
        cuda::block_dims<kBlockThreads>(), cuda::grid_dims(dim3(shape.n / kBN, shape.m / kBM)));
    cuda::launch(stream, cfg, warp_spec_gemm_kernel, shape, a, b, c);
}

}  // namespace w56
