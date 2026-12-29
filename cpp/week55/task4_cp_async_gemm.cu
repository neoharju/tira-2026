// Task 4: 3-stage cp.async.cg.shared.global pipelined GEMM + XOR swizzle + register fragment
// double-buffering + L2 CTA rasterization swizzling (GROUP_M = 8).
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 128, BN = 128, BK = 32, STAGES = 3, GROUP_M = 8;

__global__ void cp_async_gemm_kernel(Shape s, const half* __restrict__ a, const half* __restrict__ b,
                                     float* __restrict__ c) {
    // 3 stages x (128x32 + 32x128) x 2B = 49,152 bytes (48 KB dynamic shared memory).
    extern __shared__ __align__(16) half smem[];
    half (*sa)[BM][BK] = reinterpret_cast<half (*)[BM][BK]>(smem);
    half (*sb)[BK][BN] = reinterpret_cast<half (*)[BK][BN]>(smem + STAGES * BM * BK);

    // L2 CTA rasterization swizzle: sweep vertical strips of GROUP_M M-tiles to maximize L2 reuse of A & B.
    const int grid_m = s.m / BM;
    const int grid_n = s.n / BN;
    const int linear = static_cast<int>(blockIdx.y) * grid_n + static_cast<int>(blockIdx.x);
    const int tiles_per_group = GROUP_M * grid_n;
    const int group_id = linear / tiles_per_group;
    const int first_m = group_id * GROUP_M;
    const int group_size_m = (grid_m - first_m < GROUP_M) ? (grid_m - first_m) : GROUP_M;
    const int in_group = linear % tiles_per_group;
    const int tile_m = first_m + (in_group % group_size_m);
    const int tile_n = in_group / group_size_m;

    const int bm = tile_m * BM;
    const int bn = tile_n * BN;

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int wm = (warp >> 1) * 32;
    const int wn = (warp & 1) * 64;

    auto issue_stage = [&](int stage, int k0) {
#pragma unroll
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 256;
            const int ar = idx >> 2, ac = idx & 3;
            const int ac_sw = xor_swizzle_chunk(ar, ac, 4);
            ptx::cp_async_cg_16(&sa[stage][ar][ac_sw * 8], &a[(bm + ar) * s.k + k0 + ac * 8]);

            const int br = idx >> 4, bc = idx & 15;
            const int bc_sw = xor_swizzle_chunk(br, bc, 16);
            ptx::cp_async_cg_16(&sb[stage][br][bc_sw * 8], &b[(k0 + br) * s.n + bn + bc * 8]);
        }
        ptx::cp_async_commit();
    };

    const int num_k = s.k / BK;
    for (int st = 0; st < STAGES - 1 && st < num_k; ++st) {
        issue_stage(st, st * BK);
    }

    float acc[2][8][4] = {};

    for (int kt = 0; kt < num_k; ++kt) {
        const int cur = kt % STAGES;
        const int nxt = kt + STAGES - 1;
        if (nxt < num_k) {
            issue_stage(nxt % STAGES, nxt * BK);
            ptx::cp_async_wait<STAGES - 2>();
        } else {
            ptx::cp_async_wait<0>();
        }
        __syncthreads();

        // Register-fragment double buffering across the two K=16 substeps of BK=32.
        std::uint32_t fa[2][2][4];
        std::uint32_t fb[2][4][4];

        auto load_sub = [&](int buf, int ks) {
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                const int r = wm + mi * 16 + (lane & 15);
                const int cc = ks * 2 + (lane >> 4);
                const int csw = xor_swizzle_chunk(r, cc, 4);
                ptx::ldmatrix_x4(fa[buf][mi], ptx::smem_u32(&sa[cur][r][csw * 8]));
            }
#pragma unroll
            for (int ni = 0; ni < 4; ++ni) {
                const int kr = ks * 16 + (lane & 15);
                const int cc = (wn / 8) + ni * 2 + (lane >> 4);
                const int csw = xor_swizzle_chunk(kr, cc, 16);
                ptx::ldmatrix_x4_trans(fb[buf][ni], ptx::smem_u32(&sb[cur][kr][csw * 8]));
            }
        };

        load_sub(0, 0);
        load_sub(1, 1);

#pragma unroll
        for (int buf = 0; buf < 2; ++buf) {
#pragma unroll
            for (int ni = 0; ni < 4; ++ni) {
                const std::uint32_t b0[2] = {fb[buf][ni][0], fb[buf][ni][1]};
                const std::uint32_t b1[2] = {fb[buf][ni][2], fb[buf][ni][3]};
#pragma unroll
                for (int mi = 0; mi < 2; ++mi) {
                    ptx::mma_m16n8k16(acc[mi][ni * 2 + 0], fa[buf][mi], b0);
                    ptx::mma_m16n8k16(acc[mi][ni * 2 + 1], fa[buf][mi], b1);
                }
            }
        }
        __syncthreads();
    }

#pragma unroll
    for (int mi = 0; mi < 2; ++mi) {
#pragma unroll
        for (int q = 0; q < 8; ++q) {
            const int r = bm + wm + mi * 16 + (lane >> 2);
            const int col = bn + wn + q * 8 + (lane & 3) * 2;
            *reinterpret_cast<float2*>(&c[r * s.n + col]) = float2{acc[mi][q][0], acc[mi][q][1]};
            *reinterpret_cast<float2*>(&c[(r + 8) * s.n + col]) = float2{acc[mi][q][2], acc[mi][q][3]};
        }
    }
}

}  // namespace

void gemm_cp_async(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                   span<float> c) {
    constexpr std::size_t smem_bytes = static_cast<std::size_t>(STAGES) * (BM * BK + BK * BN) * sizeof(half);
    static bool configured = false;
    if (!configured) {
        cudaFuncSetAttribute(cp_async_gemm_kernel, cudaFuncAttributeMaxDynamicSharedMemorySize,
                             static_cast<int>(smem_bytes));
        configured = true;
    }
    const dim3 grid(shape.n / BN, shape.m / BM);
    cp_async_gemm_kernel<<<grid, 256, smem_bytes, stream.get()>>>(shape, a.data(), b.data(), c.data());
}

}  // namespace w55
