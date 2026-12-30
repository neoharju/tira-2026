// Task 5: Native Ada FP8 (sm_89 mma.sync.aligned.m16n8k32.row.col.f32.e4m3.e4m3.f32)
// with per-32-element block scaling (DeepGEMM math) and exact < sm_89 dequant+HMMA path.
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 64, BN = 64, BK = 32;

__global__ void fp8_block_scaled_gemm_kernel(Shape s, Fp8Blocks a, Fp8Blocks b, float* __restrict__ c) {
    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * BM;
    const int bn = static_cast<int>(blockIdx.x) * BN;
    // 8 warps arranged 2x4 -> each warp computes 32x16 (2 x 2 m16n8 tiles).
    const int wm = (warp >> 2) * 32;
    const int wn = (warp & 3) * 16;

    const int nblk = s.k / BK;
    const int grp = lane >> 2;
    const int tid_in_grp = lane & 3;

    float acc[2][2][4] = {};

#if __CUDA_ARCH__ >= 890
    // Native Ada sm_89 path: stage raw E4M3 bytes in bank-conflict-free padded shared memory
    // (BK + 16 = 48 bytes = 12 banks/row -> gcd(12, 32) = 4, 0 conflicts across 8-row groupIDs)
    // and issue QMMA.16832.F32.E4M3.E4M3.
    __shared__ alignas(16) std::uint8_t sa[BM][BK + 16];
    __shared__ alignas(16) std::uint8_t sb[BN][BK + 16];  // B^T is (N, K) row-major

    for (int blk = 0; blk < nblk; ++blk) {
        const int kb = blk * BK;
        // 256 threads load 64*32 = 2048 bytes (8 bytes/thread via uint2) for A and for B^T.
        const int r = tid >> 2;
        const int col = (tid & 3) * 8;
        *reinterpret_cast<uint2*>(&sa[r][col]) =
            *reinterpret_cast<const uint2*>(&a.values[(bm + r) * s.k + kb + col]);
        *reinterpret_cast<uint2*>(&sb[r][col]) =
            *reinterpret_cast<const uint2*>(&b.values[(bn + r) * s.k + kb + col]);
        __syncthreads();

#pragma unroll
        for (int mi = 0; mi < 2; ++mi) {
            const int ar0 = wm + mi * 16 + grp;
            const int ar1 = ar0 + 8;
            std::uint32_t ra[4];
            ra[0] = *reinterpret_cast<const std::uint32_t*>(&sa[ar0][tid_in_grp * 4]);
            ra[1] = *reinterpret_cast<const std::uint32_t*>(&sa[ar1][tid_in_grp * 4]);
            ra[2] = *reinterpret_cast<const std::uint32_t*>(&sa[ar0][tid_in_grp * 4 + 16]);
            ra[3] = *reinterpret_cast<const std::uint32_t*>(&sa[ar1][tid_in_grp * 4 + 16]);

            const float sa0 = a.scales[(bm + ar0) * nblk + blk];
            const float sa1 = a.scales[(bm + ar1) * nblk + blk];

#pragma unroll
            for (int ni = 0; ni < 2; ++ni) {
                const int br = wn + ni * 8 + grp;
                std::uint32_t rb[2];
                rb[0] = *reinterpret_cast<const std::uint32_t*>(&sb[br][tid_in_grp * 4]);
                rb[1] = *reinterpret_cast<const std::uint32_t*>(&sb[br][tid_in_grp * 4 + 16]);

                float d_blk[4] = {0.0f, 0.0f, 0.0f, 0.0f};
                ptx::mma_m16n8k32_e4m3(d_blk, ra, rb);

                const int c0 = bn + wn + ni * 8 + tid_in_grp * 2;
                const float sb0 = b.scales[c0 * nblk + blk];
                const float sb1 = b.scales[(c0 + 1) * nblk + blk];
                acc[mi][ni][0] = fmaf(d_blk[0], sa0 * sb0, acc[mi][ni][0]);
                acc[mi][ni][1] = fmaf(d_blk[1], sa0 * sb1, acc[mi][ni][1]);
                acc[mi][ni][2] = fmaf(d_blk[2], sa1 * sb0, acc[mi][ni][2]);
                acc[mi][ni][3] = fmaf(d_blk[3], sa1 * sb1, acc[mi][ni][3]);
            }
        }
        __syncthreads();
    }
#else
    // Turing/Ampere (< sm_89) path: decode E4M3 -> FP16 into XOR-swizzled shared memory, load BOTH A
    // and B^T with conflict-free ldmatrix.x4, run two HMMA 16x8x16 steps per 32-element block, and
    // apply the identical per-block scale_a * scale_b promotion.
    __shared__ alignas(16) half sa[BM][BK];
    __shared__ alignas(16) half sb[BN][BK];  // B^T staged row-major (N, K)

    for (int blk = 0; blk < nblk; ++blk) {
        const int kb = blk * BK;
        const int r = tid >> 2;
        const int cc = tid & 3;
        const int col = cc * 8;
        const int csw = xor_swizzle_chunk(r, cc, 4) * 8;
        const uint2 raw_a = *reinterpret_cast<const uint2*>(&a.values[(bm + r) * s.k + kb + col]);
        const uint2 raw_b = *reinterpret_cast<const uint2*>(&b.values[(bn + r) * s.k + kb + col]);
        const std::uint8_t* pa = reinterpret_cast<const std::uint8_t*>(&raw_a);
        const std::uint8_t* pb = reinterpret_cast<const std::uint8_t*>(&raw_b);
        half ha[8], hb[8];
#pragma unroll
        for (int t = 0; t < 8; ++t) {
            ha[t] = ptx::e4m3_to_half(pa[t]);
            hb[t] = ptx::e4m3_to_half(pb[t]);
        }
        *reinterpret_cast<uint4*>(&sa[r][csw]) = *reinterpret_cast<const uint4*>(ha);
        *reinterpret_cast<uint4*>(&sb[r][csw]) = *reinterpret_cast<const uint4*>(hb);
        __syncthreads();

        float d_blk[2][2][4] = {};
#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            // Load both 8x16 B^T slices for this warp in a single conflict-free ldmatrix.x4!
            std::uint32_t fb_all[4];
            const int br_ld = wn + (lane & 15);
            const int bcc = ks * 2 + (lane >> 4);
            ptx::ldmatrix_x4(fb_all, ptx::smem_u32(&sb[br_ld][xor_swizzle_chunk(br_ld, bcc, 4) * 8]));
            const std::uint32_t fb0[2] = {fb_all[0], fb_all[2]};
            const std::uint32_t fb1[2] = {fb_all[1], fb_all[3]};
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                std::uint32_t fa[4];
                const int ar_ld = wm + mi * 16 + (lane & 15);
                ptx::ldmatrix_x4(fa, ptx::smem_u32(&sa[ar_ld][xor_swizzle_chunk(ar_ld, bcc, 4) * 8]));
                ptx::mma_m16n8k16(d_blk[mi][0], fa, fb0);
                ptx::mma_m16n8k16(d_blk[mi][1], fa, fb1);
            }
        }

#pragma unroll
        for (int mi = 0; mi < 2; ++mi) {
            const int ar0 = wm + mi * 16 + grp;
            const int ar1 = ar0 + 8;
            const float sa0 = a.scales[(bm + ar0) * nblk + blk];
            const float sa1 = a.scales[(bm + ar1) * nblk + blk];
#pragma unroll
            for (int ni = 0; ni < 2; ++ni) {
                const int c0 = bn + wn + ni * 8 + tid_in_grp * 2;
                const float sb0 = b.scales[c0 * nblk + blk];
                const float sb1 = b.scales[(c0 + 1) * nblk + blk];
                acc[mi][ni][0] = fmaf(d_blk[mi][ni][0], sa0 * sb0, acc[mi][ni][0]);
                acc[mi][ni][1] = fmaf(d_blk[mi][ni][1], sa0 * sb1, acc[mi][ni][1]);
                acc[mi][ni][2] = fmaf(d_blk[mi][ni][2], sa1 * sb0, acc[mi][ni][2]);
                acc[mi][ni][3] = fmaf(d_blk[mi][ni][3], sa1 * sb1, acc[mi][ni][3]);
            }
        }
        __syncthreads();
    }
#endif

#pragma unroll
    for (int mi = 0; mi < 2; ++mi) {
#pragma unroll
        for (int ni = 0; ni < 2; ++ni) {
            const int r = bm + wm + mi * 16 + grp;
            const int col = bn + wn + ni * 8 + tid_in_grp * 2;
            *reinterpret_cast<float2*>(&c[r * s.n + col]) = float2{acc[mi][ni][0], acc[mi][ni][1]};
            *reinterpret_cast<float2*>(&c[(r + 8) * s.n + col]) = float2{acc[mi][ni][2], acc[mi][ni][3]};
        }
    }
}

}  // namespace

void gemm_fp8_block_scaled(cuda::stream_ref stream, Shape shape, Fp8Blocks a, Fp8Blocks b, span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<256>(),
                                       cuda::grid_dims(dim3(shape.n / BN, shape.m / BM)));
    cuda::launch(stream, cfg, fp8_block_scaled_gemm_kernel, shape, a, b, c.data());
}

}  // namespace w55
