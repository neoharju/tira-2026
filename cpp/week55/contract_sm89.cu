// Static sm_89 PTX + SASS contract kernel for Week 55 (verified automatically by check_sass.py).
// Compiles native Ada FP8 mma.sync.aligned.m16n8k32.row.col.f32.e4m3.e4m3.f32 -> QMMA.16832.F32.E4M3.E4M3
// with per-block scaling and ZERO STL/LDL register spills!
#include <cstdint>

#include "ptx_mma.hpp"

extern "C" __global__ void w55_sm89_fp8_block_scaled_contract(
    const std::uint8_t* __restrict__ a_fp8, const float* __restrict__ scale_a,
    const std::uint8_t* __restrict__ b_fp8, const float* __restrict__ scale_b,
    float* __restrict__ c, int m, int n, int k) {
    const int warp = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x) >> 5;
    const int lane = static_cast<int>(threadIdx.x & 31u);
    const int n_tiles = n / 8;
    const int tm = warp / n_tiles;
    const int tn = warp % n_tiles;
    const int r0 = tm * 16 + (lane >> 2);
    const int r1 = r0 + 8;
    const int c0 = tn * 8 + (lane & 3) * 2;
    if (tm * 16 >= m) return;

    const int nblk = k / 32;
    const int tid_in_grp = lane & 3;
    const int grp = lane >> 2;
    float acc[4] = {0.0f, 0.0f, 0.0f, 0.0f};

    for (int blk = 0; blk < nblk; ++blk) {
        const int kb = blk * 32;
        std::uint32_t ra[4], rb[2];
        ra[0] = *reinterpret_cast<const std::uint32_t*>(&a_fp8[r0 * k + kb + tid_in_grp * 4]);
        ra[1] = *reinterpret_cast<const std::uint32_t*>(&a_fp8[r1 * k + kb + tid_in_grp * 4]);
        ra[2] = *reinterpret_cast<const std::uint32_t*>(&a_fp8[r0 * k + kb + tid_in_grp * 4 + 16]);
        ra[3] = *reinterpret_cast<const std::uint32_t*>(&a_fp8[r1 * k + kb + tid_in_grp * 4 + 16]);

        const int brow = tn * 8 + grp;
        rb[0] = *reinterpret_cast<const std::uint32_t*>(&b_fp8[brow * k + kb + tid_in_grp * 4]);
        rb[1] = *reinterpret_cast<const std::uint32_t*>(&b_fp8[brow * k + kb + tid_in_grp * 4 + 16]);

        float d_blk[4] = {0.0f, 0.0f, 0.0f, 0.0f};
#if __CUDA_ARCH__ >= 890
        w55::ptx::mma_m16n8k32_e4m3(d_blk, ra, rb);
#endif
        const float sa0 = scale_a[r0 * nblk + blk];
        const float sa1 = scale_a[r1 * nblk + blk];
        const float sb0 = scale_b[c0 * nblk + blk];
        const float sb1 = scale_b[(c0 + 1) * nblk + blk];
        acc[0] = fmaf(d_blk[0], sa0 * sb0, acc[0]);
        acc[1] = fmaf(d_blk[1], sa0 * sb1, acc[1]);
        acc[2] = fmaf(d_blk[2], sa1 * sb0, acc[2]);
        acc[3] = fmaf(d_blk[3], sa1 * sb1, acc[3]);
    }

    *reinterpret_cast<float2*>(&c[r0 * n + c0]) = float2{acc[0], acc[1]};
    *reinterpret_cast<float2*>(&c[r1 * n + c0]) = float2{acc[2], acc[3]};
}
