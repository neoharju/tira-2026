// Task 6: Fused W4A16 Marlin-style GEMM for skinny LLM decode (M >= 16, multiple of 16).
// Stages FP16 activations A in shared memory and unpacks 4-bit weights B_q4 directly into
// Tensor Core registers via prmt.b32 + lop3.b32 (0xEA) + sub.f16x2 + mul.f16x2 (zero I2F!).
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 16, BN = 64, BK = 32;

// 4 warps (128 threads) per CTA: each warp owns a 16x16 output slice (two m16n8k16 tiles in N).
__global__ void marlin_w4a16_gemm_kernel(Shape s, const half* __restrict__ a,
                                         const std::uint32_t* __restrict__ b_q4,
                                         const half* __restrict__ scales, float* __restrict__ c) {
    __shared__ alignas(16) half sa[BM][BK];

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * BM;
    const int bn = static_cast<int>(blockIdx.x) * BN;
    const int wn = warp * 16;

    const int grp = lane >> 2;  // 0..7 -> column offset within an N=8 slice
    const int t = lane & 3;     // 0..3 -> selects byte t of packed uint32_t (2 nibbles = 1 half2)
    const std::uint32_t prmt_sel = 0x1111u * static_cast<std::uint32_t>(t);
    const int words_k = s.k >> 3;
    const int groups_k = s.k >> 7;

    float acc[2][4] = {};

    for (int k0 = 0; k0 < s.k; k0 += BK) {
        // 64 threads load 16x32 = 512 halves (64 uint4 chunks) into XOR-swizzled shared memory.
        if (tid < 64) {
            const int ar = tid >> 2;
            const int ac = tid & 3;
            const int ac_sw = xor_swizzle_chunk(ar, ac, 4);
            *reinterpret_cast<uint4*>(&sa[ar][ac_sw * 8]) =
                *reinterpret_cast<const uint4*>(&a[(bm + ar) * s.k + k0 + ac * 8]);
        }
        __syncthreads();

        const int grp_idx = k0 >> 7;
        // Load scales for both N=8 slices owned by this warp.
        const int col0 = bn + wn + grp;
        const int col1 = col0 + 8;
        const half2 sc0_h2 = __half2half2(__ldg(&scales[col0 * groups_k + grp_idx]));
        const half2 sc1_h2 = __half2half2(__ldg(&scales[col1 * groups_k + grp_idx]));
        const std::uint32_t sc0 = *reinterpret_cast<const std::uint32_t*>(&sc0_h2);
        const std::uint32_t sc1 = *reinterpret_cast<const std::uint32_t*>(&sc1_h2);

        // Load all 4 packed uint32_t words (= 32 INT4 weights = 16 bytes) per column in 1 coalesced uint4!
        const uint4 w0_all = *reinterpret_cast<const uint4*>(&b_q4[col0 * words_k + (k0 >> 3)]);
        const uint4 w1_all = *reinterpret_cast<const uint4*>(&b_q4[col1 * words_k + (k0 >> 3)]);
        const std::uint32_t w0_arr[4] = {w0_all.x, w0_all.y, w0_all.z, w0_all.w};
        const std::uint32_t w1_arr[4] = {w1_all.x, w1_all.y, w1_all.z, w1_all.w};

#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            std::uint32_t fa[4];
            const int r = lane & 15;
            const int cc = ks * 2 + (lane >> 4);
            const int csw = xor_swizzle_chunk(r, cc, 4);
            ptx::ldmatrix_x4(fa, ptx::smem_u32(&sa[r][csw * 8]));

            // Fused in-register Marlin dequantization straight into Tensor Core B fragments!
            const std::uint32_t fb0[2] = {
                ptx::marlin_unpack_pair(w0_arr[ks * 2 + 0], prmt_sel, sc0),
                ptx::marlin_unpack_pair(w0_arr[ks * 2 + 1], prmt_sel, sc0),
            };
            const std::uint32_t fb1[2] = {
                ptx::marlin_unpack_pair(w1_arr[ks * 2 + 0], prmt_sel, sc1),
                ptx::marlin_unpack_pair(w1_arr[ks * 2 + 1], prmt_sel, sc1),
            };

            ptx::mma_m16n8k16(acc[0], fa, fb0);
            ptx::mma_m16n8k16(acc[1], fa, fb1);
        }
        __syncthreads();
    }

#pragma unroll
    for (int ni = 0; ni < 2; ++ni) {
        const int r = bm + grp;
        const int col = bn + wn + ni * 8 + t * 2;
        *reinterpret_cast<float2*>(&c[r * s.n + col]) = float2{acc[ni][0], acc[ni][1]};
        *reinterpret_cast<float2*>(&c[(r + 8) * s.n + col]) = float2{acc[ni][2], acc[ni][3]};
    }
}

}  // namespace

void gemm_marlin_w4a16(cuda::stream_ref stream, Shape shape, span<const half> a,
                       span<const std::uint32_t> b_q4, span<const half> scales, span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<128>(),
                                       cuda::grid_dims(dim3(shape.n / BN, shape.m / BM)));
    cuda::launch(stream, cfg, marlin_w4a16_gemm_kernel, shape, a.data(), b_q4.data(), scales.data(),
                 c.data());
}

}  // namespace w55
