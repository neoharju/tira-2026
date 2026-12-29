// Task 1: Raw PTX mma.sync.aligned.m16n8k16 (sm_80+) / 2x m16n8k8 (sm_75) FP16->FP32 microkernel.
// Zero WMMA headers: explicitly maps every lane's A, B, and C register fragments.
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

// Each warp owns one 16x8 output tile of C and marches along K in steps of 16.
__global__ void mma_sync_microkernel(Shape s, const half* __restrict__ a, const half* __restrict__ b,
                                     float* __restrict__ c) {
    const int warp = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x) >> 5;
    const int lane = static_cast<int>(threadIdx.x & 31u);
    const int n_tiles = s.n / 8;
    const int tm = warp / n_tiles;
    const int tn = warp % n_tiles;
    if (tm * 16 >= s.m) return;

    const int grp = lane >> 2;         // 0..7
    const int tid = lane & 3;          // 0..3
    const int r0 = tm * 16 + grp;
    const int r1 = r0 + 8;
    const int col_b = tn * 8 + grp;

    float d[4] = {0.0f, 0.0f, 0.0f, 0.0f};
    for (int k0 = 0; k0 < s.k; k0 += 16) {
        std::uint32_t fa[4], fb[2];
        // A is row-major: contiguous pair of halves at (row, k0 + tid*2) and (row, k0 + tid*2 + 8).
        fa[0] = *reinterpret_cast<const std::uint32_t*>(&a[r0 * s.k + k0 + tid * 2]);
        fa[1] = *reinterpret_cast<const std::uint32_t*>(&a[r1 * s.k + k0 + tid * 2]);
        fa[2] = *reinterpret_cast<const std::uint32_t*>(&a[r0 * s.k + k0 + tid * 2 + 8]);
        fa[3] = *reinterpret_cast<const std::uint32_t*>(&a[r1 * s.k + k0 + tid * 2 + 8]);

        // B is stored row-major; pack column-major pairs (B[k, col_b], B[k+1, col_b]) into half2.
        const half2 b0 = __halves2half2(b[(k0 + tid * 2) * s.n + col_b],
                                        b[(k0 + tid * 2 + 1) * s.n + col_b]);
        const half2 b1 = __halves2half2(b[(k0 + tid * 2 + 8) * s.n + col_b],
                                        b[(k0 + tid * 2 + 9) * s.n + col_b]);
        fb[0] = *reinterpret_cast<const std::uint32_t*>(&b0);
        fb[1] = *reinterpret_cast<const std::uint32_t*>(&b1);

        ptx::mma_m16n8k16(d, fa, fb);
    }

    const int c_col = tn * 8 + tid * 2;
    *reinterpret_cast<float2*>(&c[r0 * s.n + c_col]) = float2{d[0], d[1]};
    *reinterpret_cast<float2*>(&c[r1 * s.n + c_col]) = float2{d[2], d[3]};
}

}  // namespace

void gemm_mma_sync(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                   span<float> c) {
    const std::size_t num_warps = static_cast<std::size_t>(shape.m / 16) * static_cast<std::size_t>(shape.n / 8);
    cuda::launch(stream, cuda::distribute<256>(num_warps * 32), mma_sync_microkernel, shape, a.data(),
                 b.data(), c.data());
}

}  // namespace w55
