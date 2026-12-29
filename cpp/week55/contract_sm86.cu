// Static sm_86 PTX + SASS contract kernel for Week 55 (verified by check_sass.py).
// Enforces zero spills + HMMA.16816.F32 + LDSM.16.M88.4 + LDSM.16.MT88.4 + LDGSTS.E.BYPASS.128.
#include <cuda_fp16.h>

#include <cstdint>

#include "ptx_mma.hpp"
#include "tasks.hpp"

extern "C" __global__ void w55_sm86_tensor_core_contract(const half* __restrict__ a,
                                                         const half* __restrict__ b,
                                                         float* __restrict__ c, int m, int n, int k) {
    constexpr int BM = 64, BN = 64, BK = 32, STAGES = 3;
    __shared__ alignas(16) half sa[STAGES][BM][BK];
    __shared__ alignas(16) half sb[STAGES][BK][BN];

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * BM;
    const int bn = static_cast<int>(blockIdx.x) * BN;
    const int wm = (warp >> 1) * 32;
    const int wn = (warp & 1) * 32;

    auto issue_stage = [&](int stage, int k0) {
        // 128 threads: each thread copies two 16B chunks of A (64*32/8 = 256 chunks) & two of B.
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 128;
            const int ar = idx >> 2, ac_c = idx & 3;
            const int ac_sw = w55::xor_swizzle_chunk(ar, ac_c, 4);
            w55::ptx::cp_async_cg_16(&sa[stage][ar][ac_sw * 8], &a[(bm + ar) * k + k0 + ac_c * 8]);

            const int br = idx >> 3, bc_c = idx & 7;
            const int bc_sw = w55::xor_swizzle_chunk(br, bc_c, 8);
            w55::ptx::cp_async_cg_16(&sb[stage][br][bc_sw * 8], &b[(k0 + br) * n + bn + bc_c * 8]);
        }
        w55::ptx::cp_async_commit();
    };

    const int num_k = k / BK;
    for (int st = 0; st < STAGES - 1 && st < num_k; ++st) issue_stage(st, st * BK);

    float acc[2][4][4] = {};
    for (int kt = 0; kt < num_k; ++kt) {
        const int cur = kt % STAGES;
        const int nxt = kt + STAGES - 1;
        if (nxt < num_k) {
            issue_stage(nxt % STAGES, nxt * BK);
            w55::ptx::cp_async_wait<STAGES - 2>();
        } else {
            w55::ptx::cp_async_wait<0>();
        }
        __syncthreads();

#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            std::uint32_t fa[2][4];
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                const int r = wm + mi * 16 + (lane & 15);
                const int cc = ks * 2 + (lane >> 4);
                const int csw = w55::xor_swizzle_chunk(r, cc, 4);
                w55::ptx::ldmatrix_x4(fa[mi], w55::ptx::smem_u32(&sa[cur][r][csw * 8]));
            }
#pragma unroll
            for (int ni = 0; ni < 2; ++ni) {
                std::uint32_t fb[4];
                const int kr = ks * 16 + (lane & 15);
                const int cc = (wn / 8) + ni * 2 + (lane >> 4);
                const int csw = w55::xor_swizzle_chunk(kr, cc, 8);
                w55::ptx::ldmatrix_x4_trans(fb, w55::ptx::smem_u32(&sb[cur][kr][csw * 8]));
                const std::uint32_t b0[2] = {fb[0], fb[1]}, b1[2] = {fb[2], fb[3]};
#pragma unroll
                for (int mi = 0; mi < 2; ++mi) {
                    w55::ptx::mma_m16n8k16(acc[mi][ni * 2 + 0], fa[mi], b0);
                    w55::ptx::mma_m16n8k16(acc[mi][ni * 2 + 1], fa[mi], b1);
                }
            }
        }
        __syncthreads();
    }

#pragma unroll
    for (int mi = 0; mi < 2; ++mi) {
#pragma unroll
        for (int q = 0; q < 4; ++q) {
            const int r = bm + wm + mi * 16 + (lane >> 2);
            const int col = bn + wn + q * 8 + (lane & 3) * 2;
            *reinterpret_cast<float2*>(&c[r * n + col]) = float2{acc[mi][q][0], acc[mi][q][1]};
            *reinterpret_cast<float2*>(&c[(r + 8) * n + col]) = float2{acc[mi][q][2], acc[mi][q][3]};
        }
    }
}
