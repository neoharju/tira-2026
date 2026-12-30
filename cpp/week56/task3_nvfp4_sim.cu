// Task 3: Online NVFP4 (e2m1 + ue4m3 16-elem scales + global FP32 tensor scale) and
// MXFP4 (e2m1 + ue8m0 32-elem scales) quantizers + INT8 Tensor Core (prmt/lop3 unpack ->
// XOR-swizzled smem -> ldmatrix.x4 -> mma.sync.aligned.m8n8k16.s8) block-scaled matmul.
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

// XOR swizzle across 2 chunks of 16 bytes (32 bytes/row) -> zero bank conflicts for ldmatrix.x4!
__device__ __forceinline__ int swizzle32_chunk(int row, int chunk) {
    return (chunk ^ ((row >> 2) & 1)) * 16;
}

// High-throughput INT8 Tensor Core FP4 GEMM (C = A * B^T):
// Cooperatively unpacks packed E2M1 nibbles ONCE per tile via branchless 7-op prmt+lop3
// `unpack_e2m1x4_s8x4` into XOR-swizzled shared memory (exact 2x-scaled INT8 in [-12, +12]),
// then executes ldmatrix.x4 + mma.sync.aligned.m8n8k16.s8 (exact K=16 NVFP4 / 2x K=16 MXFP4)
// and promotes INT32 accumulators to FP32 with per-block scales!
// Tile = 64x64x32 (TileM=64, TileN=64, 4 warps -> 32x32/warp) or 32x32x32 (for small M,N % 64 != 0).
template <bool IsNvfp4, int kTileM, int kTileN>
__global__ void matmul_fp4_tc_kernel(Shape shape, span<const std::uint8_t> a_pack, span<const std::uint8_t> a_sc,
                                     span<const std::uint8_t> b_pack, span<const std::uint8_t> b_sc,
                                     float global_scale, span<float> c) {
    constexpr int kTileK = 32;  // 32 FP4 elements = 16 bytes packed = 32 bytes unpacked INT8
    constexpr int kScalesPerTile = IsNvfp4 ? 2 : 1;
    constexpr int kWarpM = kTileM / 2;   // 2x2 warp grid = 4 warps (128 threads)
    constexpr int kWarpN = kTileN / 2;
    constexpr int kFragM = kWarpM / 8;   // 4 (for 64x64) or 2 (for 32x32)
    constexpr int kFragN = kWarpN / 8;

    __shared__ alignas(16) std::int8_t a_sh[kTileM][kTileK];
    __shared__ alignas(16) std::int8_t b_sh[kTileN][kTileK];
    __shared__ float a_sc_sh[kTileM][kScalesPerTile];
    __shared__ float b_sc_sh[kTileN][kScalesPerTile];

    const int tid = static_cast<int>(threadIdx.x);  // 0..127 (4 warps)
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * kTileM;
    const int bn = static_cast<int>(blockIdx.x) * kTileN;
    const int warp_m = (warp >> 1) * kWarpM;
    const int warp_n = (warp & 1) * kWarpN;

    const int words_per_row = shape.k / 8;  // 4 uint32s per 32 FP4 elements
    const int scales_per_row = shape.k / (IsNvfp4 ? 16 : 32);
    const auto* a_u32 = reinterpret_cast<const std::uint32_t*>(a_pack.data());
    const auto* b_u32 = reinterpret_cast<const std::uint32_t*>(b_pack.data());

    float fp32_acc[kFragM][kFragN][2] = {};
    const float g_factor = 0.25f * global_scale;

    const int num_tiles = shape.k / kTileK;
    for (int t = 0; t < num_tiles; ++t) {
        // 128 threads cooperatively unpack A (kTileM rows x 2 chunks of 16B) and B (kTileN rows x 2 chunks)
        // in ONE vectorized pass using branchless prmt+lop3 unpack_e2m1x4_s8x4!
        constexpr int kChunksA = kTileM * 2;  // 128 (for 64) or 64 (for 32)
        if (tid < kChunksA) {
            const int r = tid >> 1;
            const int ch = tid & 1;  // chunk 0 = k[0..15], chunk 1 = k[16..31]
            const uint2 raw_a = *reinterpret_cast<const uint2*>(&a_u32[(bm + r) * words_per_row + t * 4 + ch * 2]);
            const uint4 unp_a{
                ptx::unpack_e2m1x4_s8x4(raw_a.x),
                ptx::unpack_e2m1x4_s8x4(raw_a.x >> 16),
                ptx::unpack_e2m1x4_s8x4(raw_a.y),
                ptx::unpack_e2m1x4_s8x4(raw_a.y >> 16),
            };
            *reinterpret_cast<uint4*>(&a_sh[r][swizzle32_chunk(r, ch)]) = unp_a;

            const uint2 raw_b = *reinterpret_cast<const uint2*>(&b_u32[(bn + r) * words_per_row + t * 4 + ch * 2]);
            const uint4 unp_b{
                ptx::unpack_e2m1x4_s8x4(raw_b.x),
                ptx::unpack_e2m1x4_s8x4(raw_b.x >> 16),
                ptx::unpack_e2m1x4_s8x4(raw_b.y),
                ptx::unpack_e2m1x4_s8x4(raw_b.y >> 16),
            };
            *reinterpret_cast<uint4*>(&b_sh[r][swizzle32_chunk(r, ch)]) = unp_b;
        }
        if (tid < kTileM * kScalesPerTile) {
            const int r = tid / kScalesPerTile;
            const int s = tid % kScalesPerTile;
            const std::uint8_t ca = a_sc[(bm + r) * scales_per_row + t * kScalesPerTile + s];
            const std::uint8_t cb = b_sc[(bn + r) * scales_per_row + t * kScalesPerTile + s];
            if constexpr (IsNvfp4) {
                a_sc_sh[r][s] = decode_ue4m3(ca) * g_factor;
                b_sc_sh[r][s] = decode_ue4m3(cb);
            } else {
                a_sc_sh[r][s] = decode_ue8m0(ca) * g_factor;
                b_sc_sh[r][s] = decode_ue8m0(cb);
            }
        }
        __syncthreads();

        const int row_in_frag = lane >> 2;  // 0..7
        const int col_pair = (lane & 3) * 2;

        if constexpr (IsNvfp4) {
            // Two independent K=16 NVFP4 blocks -> exact 1:1 match with mma.m8n8k16.s8!
#pragma unroll
            for (int sb = 0; sb < 2; ++sb) {
                std::uint32_t a_frag[4];
                std::uint32_t b_frag[4];
                const int a_row = warp_m + (lane & (kWarpM - 1));
                const int b_row = warp_n + (lane & (kWarpN - 1));
                ptx::ldmatrix_x4(a_frag, &a_sh[a_row][swizzle32_chunk(a_row, sb)]);
                ptx::ldmatrix_x4(b_frag, &b_sh[b_row][swizzle32_chunk(b_row, sb)]);

#pragma unroll
                for (int p = 0; p < kFragM; ++p) {
                    const float sa = a_sc_sh[warp_m + 8 * p + row_in_frag][sb];
#pragma unroll
                    for (int q = 0; q < kFragN; ++q) {
                        int d[2] = {0, 0};
                        ptx::mma_8x8x16_s8(d, a_frag[p], b_frag[q]);
                        const float sb0 = b_sc_sh[warp_n + 8 * q + col_pair][sb];
                        const float sb1 = b_sc_sh[warp_n + 8 * q + col_pair + 1][sb];
                        fp32_acc[p][q][0] = fmaf(static_cast<float>(d[0]), sa * sb0, fp32_acc[p][q][0]);
                        fp32_acc[p][q][1] = fmaf(static_cast<float>(d[1]), sa * sb1, fp32_acc[p][q][1]);
                    }
                }
            }
        } else {
            // One K=32 MXFP4 block -> accumulate 2 x mma.m8n8k16.s8 into INT32, promote ONCE!
            int d[kFragM][kFragN][2] = {};
#pragma unroll
            for (int sb = 0; sb < 2; ++sb) {
                std::uint32_t a_frag[4];
                std::uint32_t b_frag[4];
                const int a_row = warp_m + (lane & (kWarpM - 1));
                const int b_row = warp_n + (lane & (kWarpN - 1));
                ptx::ldmatrix_x4(a_frag, &a_sh[a_row][swizzle32_chunk(a_row, sb)]);
                ptx::ldmatrix_x4(b_frag, &b_sh[b_row][swizzle32_chunk(b_row, sb)]);
#pragma unroll
                for (int p = 0; p < kFragM; ++p) {
#pragma unroll
                    for (int q = 0; q < kFragN; ++q) {
                        ptx::mma_8x8x16_s8(d[p][q], a_frag[p], b_frag[q]);
                    }
                }
            }
#pragma unroll
            for (int p = 0; p < kFragM; ++p) {
                const float sa = a_sc_sh[warp_m + 8 * p + row_in_frag][0];
#pragma unroll
                for (int q = 0; q < kFragN; ++q) {
                    const float sb0 = b_sc_sh[warp_n + 8 * q + col_pair][0];
                    const float sb1 = b_sc_sh[warp_n + 8 * q + col_pair + 1][0];
                    fp32_acc[p][q][0] = fmaf(static_cast<float>(d[p][q][0]), sa * sb0, fp32_acc[p][q][0]);
                    fp32_acc[p][q][1] = fmaf(static_cast<float>(d[p][q][1]), sa * sb1, fp32_acc[p][q][1]);
                }
            }
        }
        __syncthreads();
    }

#pragma unroll
    for (int p = 0; p < kFragM; ++p) {
#pragma unroll
        for (int q = 0; q < kFragN; ++q) {
            const int row = bm + warp_m + 8 * p + (lane >> 2);
            const int col = bn + warp_n + 8 * q + (lane & 3) * 2;
            *reinterpret_cast<float2*>(&c[row * shape.n + col]) = {fp32_acc[p][q][0], fp32_acc[p][q][1]};
        }
    }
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
    const float gs = a.tensor_scale * b_t.tensor_scale;
    if ((shape.m % 64) == 0 && (shape.n % 64) == 0) {
        const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(shape.n / 64, shape.m / 64)));
        cuda::launch(stream, cfg, matmul_fp4_tc_kernel<true, 64, 64>, shape, a.packed, a.scales, b_t.packed, b_t.scales,
                     gs, c);
    } else {
        const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
        cuda::launch(stream, cfg, matmul_fp4_tc_kernel<true, 32, 32>, shape, a.packed, a.scales, b_t.packed, b_t.scales,
                     gs, c);
    }
}

void matmul_mxfp4(cuda::stream_ref stream, Shape shape, Mxfp4Matrix a, Mxfp4Matrix b_t, span<float> c) {
    if ((shape.m % 64) == 0 && (shape.n % 64) == 0) {
        const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(shape.n / 64, shape.m / 64)));
        cuda::launch(stream, cfg, matmul_fp4_tc_kernel<false, 64, 64>, shape, a.packed, a.scales, b_t.packed, b_t.scales,
                     1.0f, c);
    } else {
        const auto cfg = cuda::make_config(cuda::block_dims<128>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
        cuda::launch(stream, cfg, matmul_fp4_tc_kernel<false, 32, 32>, shape, a.packed, a.scales, b_t.packed, b_t.scales,
                     1.0f, c);
    }
}

}  // namespace w56
