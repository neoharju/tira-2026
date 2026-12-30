// Task 2: ldmatrix.sync.aligned.m8n8.x4 (+ .trans) shared-memory tiled GEMM (128x128x16).
// Replaces scalar shared loads with warp-collective LDSM.16.M88.4 and LDSM.16.MT88.4.
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 128, BN = 128, BK = 16;

// Padded shared memory stride (+8 halves = +16 bytes) avoids basic conflict while keeping 16B alignment.
__global__ void ldmatrix_gemm_kernel(Shape s, const half* __restrict__ a, const half* __restrict__ b,
                                     float* __restrict__ c) {
    __shared__ alignas(16) half sa[BM][BK + 8];
    __shared__ alignas(16) half sb[BK][BN + 8];

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * BM;
    const int bn = static_cast<int>(blockIdx.x) * BN;
    // 8 warps arranged 4x2 -> each warp computes 32x64 (2 x 8 m16n8 tiles = 64 float accumulators).
    const int wm = (warp >> 1) * 32;
    const int wn = (warp & 1) * 64;

    float acc[2][8][4] = {};

    for (int k0 = 0; k0 < s.k; k0 += BK) {
        const int ar = tid >> 1, ac = (tid & 1) * 8;
        *reinterpret_cast<uint4*>(&sa[ar][ac]) =
            *reinterpret_cast<const uint4*>(&a[(bm + ar) * s.k + k0 + ac]);
        const int br = tid >> 4, bc = (tid & 15) * 8;
        *reinterpret_cast<uint4*>(&sb[br][bc]) =
            *reinterpret_cast<const uint4*>(&b[(k0 + br) * s.n + bn + bc]);
        __syncthreads();

        std::uint32_t fa[2][4];
#pragma unroll
        for (int mi = 0; mi < 2; ++mi) {
            ptx::ldmatrix_x4(fa[mi], ptx::smem_u32(&sa[wm + mi * 16 + (lane & 15)][(lane >> 4) * 8]));
        }
#pragma unroll
        for (int ni = 0; ni < 4; ++ni) {
            std::uint32_t fb[4];
            ptx::ldmatrix_x4_trans(fb, ptx::smem_u32(&sb[lane & 15][wn + ni * 16 + (lane >> 4) * 8]));
            const std::uint32_t b0[2] = {fb[0], fb[1]};
            const std::uint32_t b1[2] = {fb[2], fb[3]};
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                ptx::mma_m16n8k16(acc[mi][ni * 2 + 0], fa[mi], b0);
                ptx::mma_m16n8k16(acc[mi][ni * 2 + 1], fa[mi], b1);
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

void gemm_ldmatrix(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                   span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<256>(),
                                       cuda::grid_dims(dim3(shape.n / BN, shape.m / BM)));
    cuda::launch(stream, cfg, ldmatrix_gemm_kernel, shape, a.data(), b.data(), c.data());
}

}  // namespace w55
