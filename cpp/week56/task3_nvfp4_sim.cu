// Task 3: Online NVFP4 (e2m1 + ue4m3 16-elem scales + global FP32 tensor scale) and
// MXFP4 (e2m1 + ue8m0 32-elem scales) quantizers + PTX prmt/lop3/dp4a block-scaled matmul.
#include <cmath>
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w56 {

namespace {

// Each warp quantizes 2 blocks of 16 elements (NVFP4).
__global__ void quantize_nvfp4_kernel(span<const float> in, float tensor_scale,
                                      span<std::uint8_t> packed, span<std::uint8_t> scales) {
    const int tid = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    const int half_warp = tid >> 4;
    const int lane16 = tid & 15;
    const int total_blocks = static_cast<int>(in.size()) / 16;
    if (half_warp >= total_blocks) return;

    const float val = in[half_warp * 16 + lane16];
    float amax = fabsf(val);
    // 16-lane butterfly max reduction inside the warp.
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 8));
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 4));
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 2));
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 1));

    const float denom = 6.0f * (tensor_scale > 0.0f ? tensor_scale : 1.0f);
    const std::uint8_t sc_code = encode_ue4m3(amax / denom);
    const float eff_scale = decode_ue4m3(sc_code) * (tensor_scale > 0.0f ? tensor_scale : 1.0f);
    const float inv_scale = eff_scale > 0.0f ? (1.0f / eff_scale) : 0.0f;
    const std::uint8_t q = encode_e2m1(val * inv_scale);
    const std::uint8_t q_hi = static_cast<std::uint8_t>(__shfl_down_sync(0xffffffffu, static_cast<int>(q), 1));
    if ((lane16 & 1) == 0) {
        packed[half_warp * 8 + (lane16 >> 1)] = static_cast<std::uint8_t>((q_hi << 4) | (q & 0x0Fu));
    }
    if (lane16 == 0) scales[half_warp] = sc_code;
}

// Each warp quantizes 1 block of 32 elements (MXFP4).
__global__ void quantize_mxfp4_kernel(span<const float> in, span<std::uint8_t> packed, span<std::uint8_t> scales) {
    const int tid = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int total_blocks = static_cast<int>(in.size()) / 32;
    if (warp >= total_blocks) return;

    const float val = in[warp * 32 + lane];
    float amax = fabsf(val);
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 16));
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 8));
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 4));
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 2));
    amax = fmaxf(amax, __shfl_xor_sync(0xffffffffu, amax, 1));

    const std::uint8_t sc_code = encode_ue8m0(amax / 6.0f);
    const float sc = decode_ue8m0(sc_code);
    const float inv_sc = sc > 0.0f ? (1.0f / sc) : 0.0f;
    const std::uint8_t q = encode_e2m1(val * inv_sc);
    const std::uint8_t q_hi = static_cast<std::uint8_t>(__shfl_down_sync(0xffffffffu, static_cast<int>(q), 1));
    if ((lane & 1) == 0) {
        packed[warp * 16 + (lane >> 1)] = static_cast<std::uint8_t>((q_hi << 4) | (q & 0x0Fu));
    }
    if (lane == 0) scales[warp] = sc_code;
}

// Tiled 32x32 block-scaled FP4 GEMM (C = A * B^T) using PTX prmt.b32 + lop3.b32 + dp4a.s32.s32.
// Works for both NVFP4 (block_size = 16, ue4m3) and MXFP4 (block_size = 32, ue8m0).
template <bool IsNvfp4>
__global__ void matmul_fp4_kernel(Shape shape, span<const std::uint8_t> a_pack, span<const std::uint8_t> a_sc,
                                  span<const std::uint8_t> b_pack, span<const std::uint8_t> b_sc,
                                  float global_scale, span<float> c) {
    constexpr int kTileM = 32;
    constexpr int kTileN = 32;
    constexpr int kTileK = 32;             // 32 FP4 elements = 16 packed bytes = 4 uint32 words
    constexpr int kWordsK = kTileK / 8;    // 4 uint32 words per row
    constexpr int kScalesPerTile = IsNvfp4 ? 2 : 1;

    __shared__ std::uint32_t a_sh[kTileM][kWordsK];
    __shared__ std::uint32_t b_sh[kTileN][kWordsK];
    __shared__ float a_sc_sh[kTileM][kScalesPerTile];
    __shared__ float b_sc_sh[kTileN][kScalesPerTile];

    const int tx = static_cast<int>(threadIdx.x);  // 0..15 -> 2 cols per thread
    const int ty = static_cast<int>(threadIdx.y);  // 0..15 -> 2 rows per thread
    const int tid = ty * 16 + tx;                  // 0..255
    const int bm = static_cast<int>(blockIdx.y) * kTileM;
    const int bn = static_cast<int>(blockIdx.x) * kTileN;

    const int words_per_row = shape.k / 8;
    const int scales_per_row = shape.k / (IsNvfp4 ? 16 : 32);

    float acc00 = 0.0f, acc01 = 0.0f, acc10 = 0.0f, acc11 = 0.0f;

    const int num_tiles = shape.k / kTileK;
    for (int t = 0; t < num_tiles; ++t) {
        if (tid < kTileM * kWordsK) {
            const int r = tid / kWordsK;
            const int w = tid % kWordsK;
            const auto* a_u32 = reinterpret_cast<const std::uint32_t*>(a_pack.data());
            const auto* b_u32 = reinterpret_cast<const std::uint32_t*>(b_pack.data());
            a_sh[r][w] = a_u32[(bm + r) * words_per_row + t * kWordsK + w];
            b_sh[r][w] = b_u32[(bn + r) * words_per_row + t * kWordsK + w];
        }
        if (tid < kTileM * kScalesPerTile) {
            const int r = tid / kScalesPerTile;
            const int s = tid % kScalesPerTile;
            const std::uint8_t ca = a_sc[(bm + r) * scales_per_row + t * kScalesPerTile + s];
            const std::uint8_t cb = b_sc[(bn + r) * scales_per_row + t * kScalesPerTile + s];
            if constexpr (IsNvfp4) {
                a_sc_sh[r][s] = decode_ue4m3(ca);
                b_sc_sh[r][s] = decode_ue4m3(cb);
            } else {
                a_sc_sh[r][s] = decode_ue8m0(ca);
                b_sc_sh[r][s] = decode_ue8m0(cb);
            }
        }
        __syncthreads();

        const int r0 = ty * 2;
        const int r1 = r0 + 1;
        const int c0 = tx * 2;
        const int c1 = c0 + 1;

        if constexpr (IsNvfp4) {
            // Two 16-element NVFP4 blocks per 32-element K tile.
#pragma unroll
            for (int sb = 0; sb < 2; ++sb) {
                int d00 = 0, d01 = 0, d10 = 0, d11 = 0;
#pragma unroll
                for (int w = 0; w < 2; ++w) {
                    const std::uint32_t aw0 = a_sh[r0][sb * 2 + w];
                    const std::uint32_t aw1 = a_sh[r1][sb * 2 + w];
                    const std::uint32_t bw0 = b_sh[c0][sb * 2 + w];
                    const std::uint32_t bw1 = b_sh[c1][sb * 2 + w];

                    const std::uint32_t a0_lo = ptx::unpack_e2m1x4_s8x4(aw0);
                    const std::uint32_t a0_hi = ptx::unpack_e2m1x4_s8x4(aw0 >> 16);
                    const std::uint32_t a1_lo = ptx::unpack_e2m1x4_s8x4(aw1);
                    const std::uint32_t a1_hi = ptx::unpack_e2m1x4_s8x4(aw1 >> 16);

                    const std::uint32_t b0_lo = ptx::unpack_e2m1x4_s8x4(bw0);
                    const std::uint32_t b0_hi = ptx::unpack_e2m1x4_s8x4(bw0 >> 16);
                    const std::uint32_t b1_lo = ptx::unpack_e2m1x4_s8x4(bw1);
                    const std::uint32_t b1_hi = ptx::unpack_e2m1x4_s8x4(bw1 >> 16);

                    d00 = ptx::dp4a_s8(a0_lo, b0_lo, d00);
                    d00 = ptx::dp4a_s8(a0_hi, b0_hi, d00);
                    d01 = ptx::dp4a_s8(a0_lo, b1_lo, d01);
                    d01 = ptx::dp4a_s8(a0_hi, b1_hi, d01);
                    d10 = ptx::dp4a_s8(a1_lo, b0_lo, d10);
                    d10 = ptx::dp4a_s8(a1_hi, b0_hi, d10);
                    d11 = ptx::dp4a_s8(a1_lo, b1_lo, d11);
                    d11 = ptx::dp4a_s8(a1_hi, b1_hi, d11);
                }
                const float g = 0.25f * global_scale;
                const float sa0 = a_sc_sh[r0][sb] * g;
                const float sa1 = a_sc_sh[r1][sb] * g;
                const float sb0 = b_sc_sh[c0][sb];
                const float sb1 = b_sc_sh[c1][sb];
                acc00 = fmaf(static_cast<float>(d00), sa0 * sb0, acc00);
                acc01 = fmaf(static_cast<float>(d01), sa0 * sb1, acc01);
                acc10 = fmaf(static_cast<float>(d10), sa1 * sb0, acc10);
                acc11 = fmaf(static_cast<float>(d11), sa1 * sb1, acc11);
            }
        } else {
            // One 32-element MXFP4 block per 32-element K tile.
            int d00 = 0, d01 = 0, d10 = 0, d11 = 0;
#pragma unroll
            for (int w = 0; w < 4; ++w) {
                const std::uint32_t aw0 = a_sh[r0][w];
                const std::uint32_t aw1 = a_sh[r1][w];
                const std::uint32_t bw0 = b_sh[c0][w];
                const std::uint32_t bw1 = b_sh[c1][w];

                const std::uint32_t a0_lo = ptx::unpack_e2m1x4_s8x4(aw0);
                const std::uint32_t a0_hi = ptx::unpack_e2m1x4_s8x4(aw0 >> 16);
                const std::uint32_t a1_lo = ptx::unpack_e2m1x4_s8x4(aw1);
                const std::uint32_t a1_hi = ptx::unpack_e2m1x4_s8x4(aw1 >> 16);

                const std::uint32_t b0_lo = ptx::unpack_e2m1x4_s8x4(bw0);
                const std::uint32_t b0_hi = ptx::unpack_e2m1x4_s8x4(bw0 >> 16);
                const std::uint32_t b1_lo = ptx::unpack_e2m1x4_s8x4(bw1);
                const std::uint32_t b1_hi = ptx::unpack_e2m1x4_s8x4(bw1 >> 16);

                d00 = ptx::dp4a_s8(a0_lo, b0_lo, d00);
                d00 = ptx::dp4a_s8(a0_hi, b0_hi, d00);
                d01 = ptx::dp4a_s8(a0_lo, b1_lo, d01);
                d01 = ptx::dp4a_s8(a0_hi, b1_hi, d01);
                d10 = ptx::dp4a_s8(a1_lo, b0_lo, d10);
                d10 = ptx::dp4a_s8(a1_hi, b0_hi, d10);
                d11 = ptx::dp4a_s8(a1_lo, b1_lo, d11);
                d11 = ptx::dp4a_s8(a1_hi, b1_hi, d11);
            }
            const float sa0 = a_sc_sh[r0][0] * 0.25f;
            const float sa1 = a_sc_sh[r1][0] * 0.25f;
            const float sb0 = b_sc_sh[c0][0];
            const float sb1 = b_sc_sh[c1][0];
            acc00 = fmaf(static_cast<float>(d00), sa0 * sb0, acc00);
            acc01 = fmaf(static_cast<float>(d01), sa0 * sb1, acc01);
            acc10 = fmaf(static_cast<float>(d10), sa1 * sb0, acc10);
            acc11 = fmaf(static_cast<float>(d11), sa1 * sb1, acc11);
        }
        __syncthreads();
    }

    const int gr0 = bm + ty * 2;
    const int gc0 = bn + tx * 2;
    c[gr0 * shape.n + gc0] = acc00;
    c[gr0 * shape.n + gc0 + 1] = acc01;
    c[(gr0 + 1) * shape.n + gc0] = acc10;
    c[(gr0 + 1) * shape.n + gc0 + 1] = acc11;
}

}  // namespace

void quantize_nvfp4(cuda::stream_ref stream, span<const float> in, float tensor_scale,
                    span<std::uint8_t> packed, span<std::uint8_t> scales) {
    cuda::launch(stream, cuda::distribute<256>(in.size()), quantize_nvfp4_kernel, in, tensor_scale, packed, scales);
}

void quantize_mxfp4(cuda::stream_ref stream, span<const float> in,
                    span<std::uint8_t> packed, span<std::uint8_t> scales) {
    cuda::launch(stream, cuda::distribute<256>(in.size()), quantize_mxfp4_kernel, in, packed, scales);
}

void matmul_nvfp4(cuda::stream_ref stream, Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
    cuda::launch(stream, cfg, matmul_fp4_kernel<true>, shape, a.packed, a.scales, b_t.packed, b_t.scales,
                 a.tensor_scale * b_t.tensor_scale, c);
}

void matmul_mxfp4(cuda::stream_ref stream, Shape shape, Mxfp4Matrix a, Mxfp4Matrix b_t, span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
    cuda::launch(stream, cfg, matmul_fp4_kernel<false>, shape, a.packed, a.scales, b_t.packed, b_t.scales, 1.0f, c);
}

}  // namespace w56
