// Task 4: Multi-stage pipelined Tensor Core GEMM (3-stage cp.async.cg.shared.global on sm_80+;
// 2-stage register-prefetched double-buffered pipeline fitting 2 CTAs/SM in 64 KB smem on sm_75)
// + zero-bank-conflict XOR swizzle + interleaved register fragment double-buffering + L2 CTA swizzle.
#include <cuda_runtime.h>

#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 128, BN = 128, BK = 32, GROUP_M = 8;
#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
constexpr int kDevStages = 3;
#else
constexpr int kDevStages = 2;
#endif

__global__ __launch_bounds__(256, 2) void cp_async_gemm_kernel(Shape s, const half* __restrict__ a,
                                                               const half* __restrict__ b,
                                                               float* __restrict__ c) {
    // sm_80+: 3 stages x 16 KB = 48 KB dynamic smem (2 CTAs/SM on 100 KB Ampere/Ada smem).
    // sm_75:  2 stages x 16 KB = 32 KB dynamic smem (2 CTAs/SM on 64 KB Turing smem!).
    extern __shared__ __align__(16) half smem[];
    half (*sa)[BM][BK] = reinterpret_cast<half (*)[BM][BK]>(smem);
    half (*sb)[BK][BN] = reinterpret_cast<half (*)[BK][BN]>(smem + kDevStages * BM * BK);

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

    const int num_k = s.k / BK;
    float acc[2][8][4] = {};

    auto compute_stage = [&](int cur) {
        // True interleaved register double-buffering: hold only 1 active + 1 prefetch B quad (8 regs)
        // instead of materializing all 32 B fragment regs upfront, keeping reg count <= 128 (0 spills!).
        auto load_a = [&](std::uint32_t (&fa)[2][4], int ks) {
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                const int r = wm + mi * 16 + (lane & 15);
                const int cc = ks * 2 + (lane >> 4);
                const int csw = xor_swizzle_chunk(r, cc, 4);
                ptx::ldmatrix_x4(fa[mi], ptx::smem_u32(&sa[cur][r][csw * 8]));
            }
        };
        auto load_b = [&](std::uint32_t (&fb)[4], int ks, int ni) {
            const int kr = ks * 16 + (lane & 15);
            const int cc = (wn / 8) + ni * 2 + (lane >> 4);
            const int csw = xor_swizzle_chunk(kr, cc, 16);
            ptx::ldmatrix_x4_trans(fb, ptx::smem_u32(&sb[cur][kr][csw * 8]));
        };

#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            std::uint32_t fa[2][4];
            std::uint32_t fb[2][4];
            load_a(fa, ks);
            load_b(fb[0], ks, 0);
#pragma unroll
            for (int ni = 0; ni < 4; ++ni) {
                if (ni + 1 < 4) load_b(fb[(ni + 1) & 1], ks, ni + 1);
                const int cur_b = ni & 1;
                const std::uint32_t b0[2] = {fb[cur_b][0], fb[cur_b][1]};
                const std::uint32_t b1[2] = {fb[cur_b][2], fb[cur_b][3]};
#pragma unroll
                for (int mi = 0; mi < 2; ++mi) {
                    ptx::mma_m16n8k16(acc[mi][ni * 2 + 0], fa[mi], b0);
                    ptx::mma_m16n8k16(acc[mi][ni * 2 + 1], fa[mi], b1);
                }
            }
        }
    };

#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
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

    for (int st = 0; st < kDevStages - 1 && st < num_k; ++st) {
        issue_stage(st, st * BK);
    }

    for (int kt = 0; kt < num_k; ++kt) {
        const int cur = kt % kDevStages;
        const int nxt = kt + kDevStages - 1;
        if (nxt < num_k) {
            issue_stage(nxt % kDevStages, nxt * BK);
            ptx::cp_async_wait<kDevStages - 2>();
        } else {
            ptx::cp_async_wait<0>();
        }
        __syncthreads();
        compute_stage(cur);
        __syncthreads();
    }
#else
    // Turing sm_75 software-pipelined 2-stage double buffer: issue global uint4 loads for tile kt+1
    // into registers BEFORE computing tile kt so DRAM/L2 loads overlap Tensor Core HMMA execution!
    auto store_tile = [&](int stage, const uint4 (&ra)[2], const uint4 (&rb)[2]) {
#pragma unroll
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 256;
            const int ar = idx >> 2, ac = idx & 3;
            *reinterpret_cast<uint4*>(&sa[stage][ar][xor_swizzle_chunk(ar, ac, 4) * 8]) = ra[p];
            const int br = idx >> 4, bc = idx & 15;
            *reinterpret_cast<uint4*>(&sb[stage][br][xor_swizzle_chunk(br, bc, 16) * 8]) = rb[p];
        }
    };
    auto prefetch_gmem = [&](int k0, uint4 (&ra)[2], uint4 (&rb)[2]) {
#pragma unroll
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 256;
            const int ar = idx >> 2, ac = idx & 3;
            ra[p] = *reinterpret_cast<const uint4*>(&a[(bm + ar) * s.k + k0 + ac * 8]);
            const int br = idx >> 4, bc = idx & 15;
            rb[p] = *reinterpret_cast<const uint4*>(&b[(k0 + br) * s.n + bn + bc * 8]);
        }
    };

    uint4 reg_a[2], reg_b[2];
    if (num_k > 0) {
        prefetch_gmem(0, reg_a, reg_b);
        store_tile(0, reg_a, reg_b);
        __syncthreads();
    }

    for (int kt = 0; kt < num_k; ++kt) {
        const int cur = kt & 1;
        const int nxt = cur ^ 1;
        if (kt + 1 < num_k) {
            prefetch_gmem((kt + 1) * BK, reg_a, reg_b);
        }
        compute_stage(cur);
        if (kt + 1 < num_k) {
            store_tile(nxt, reg_a, reg_b);
            __syncthreads();
        }
    }
#endif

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
    static std::size_t smem_bytes = [] {
        int major = 7;
        cudaDeviceGetAttribute(&major, cudaDevAttrComputeCapabilityMajor, 0);
        const int stages = (major >= 8) ? 3 : 2;
        const std::size_t bytes = static_cast<std::size_t>(stages) * (BM * BK + BK * BN) * sizeof(half);
        cudaFuncSetAttribute(cp_async_gemm_kernel, cudaFuncAttributeMaxDynamicSharedMemorySize,
                             static_cast<int>(bytes));
        return bytes;
    }();
    const dim3 grid(shape.n / BN, shape.m / BM);
    cp_async_gemm_kernel<<<grid, 256, smem_bytes, stream.get()>>>(shape, a.data(), b.data(), c.data());
}

}  // namespace w55
