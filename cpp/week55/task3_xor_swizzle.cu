// Task 3: 0-bank-conflict XOR-swizzled shared-memory layout (zero padding waste, 0 conflicts on
// both 128-bit coalesced writes and ldmatrix.x4 / ldmatrix.x4.trans reads).
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 128, BN = 128, BK = 32;

__global__ __launch_bounds__(256, 2) void xor_swizzle_gemm_kernel(Shape s, const half* __restrict__ a,
                                                                  const half* __restrict__ b,
                                                                  float* __restrict__ c) {
    // Zero padding bytes: A is 128x32 (4 chunks/row -> shift=1, mask=3); B is 32x128 (16 chunks/row -> mask=7).
    __shared__ alignas(16) half sa[BM][BK];
    __shared__ alignas(16) half sb[BK][BN];

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * BM;
    const int bn = static_cast<int>(blockIdx.x) * BN;
    const int wm = (warp >> 1) * 32;
    const int wn = (warp & 1) * 64;

    float acc[2][8][4] = {};

    for (int k0 = 0; k0 < s.k; k0 += BK) {
        // Sequential non-unrolled 2-pass copy keeps live temporaries minimal -> REG <= 128, STACK: 0.
#pragma unroll 1
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 256;
            const int ar = idx >> 2, ac = idx & 3;
            *reinterpret_cast<uint4*>(&sa[ar][xor_swizzle_chunk(ar, ac, 4) * 8]) =
                *reinterpret_cast<const uint4*>(&a[(bm + ar) * s.k + k0 + ac * 8]);

            const int br = idx >> 4, bc = idx & 15;
            *reinterpret_cast<uint4*>(&sb[br][xor_swizzle_chunk(br, bc, 16) * 8]) =
                *reinterpret_cast<const uint4*>(&b[(k0 + br) * s.n + bn + bc * 8]);
        }
        __syncthreads();

#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            std::uint32_t fa[2][4];
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                const int r = wm + mi * 16 + (lane & 15);
                const int cc = ks * 2 + (lane >> 4);
                const int csw = xor_swizzle_chunk(r, cc, 4);
                ptx::ldmatrix_x4(fa[mi], ptx::smem_u32(&sa[r][csw * 8]));
            }
#pragma unroll
            for (int ni = 0; ni < 4; ++ni) {
                std::uint32_t fb[4];
                const int kr = ks * 16 + (lane & 15);
                const int cc = (wn / 8) + ni * 2 + (lane >> 4);
                const int csw = xor_swizzle_chunk(kr, cc, 16);
                ptx::ldmatrix_x4_trans(fb, ptx::smem_u32(&sb[kr][csw * 8]));
                const std::uint32_t b0[2] = {fb[0], fb[1]};
                const std::uint32_t b1[2] = {fb[2], fb[3]};
#pragma unroll
                for (int mi = 0; mi < 2; ++mi) {
                    ptx::mma_m16n8k16(acc[mi][ni * 2 + 0], fa[mi], b0);
                    ptx::mma_m16n8k16(acc[mi][ni * 2 + 1], fa[mi], b1);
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

void gemm_xor_swizzle(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                      span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<256>(),
                                       cuda::grid_dims(dim3(shape.n / BN, shape.m / BM)));
    cuda::launch(stream, cfg, xor_swizzle_gemm_kernel, shape, a.data(), b.data(), c.data());
}

}  // namespace w55
