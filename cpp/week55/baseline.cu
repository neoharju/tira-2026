// Baselines for Week 55 tasks.
#include <cuda/buffer>
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55::baseline {

namespace {

__global__ void naive_gemm_kernel(Shape s, const half* __restrict__ a, const half* __restrict__ b,
                                  float* __restrict__ c) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= s.m * s.n) return;
    const int i = idx / s.n, j = idx % s.n;
    float sum = 0.0f;
    for (int k = 0; k < s.k; ++k) {
        sum = fmaf(__half2float(a[i * s.k + k]), __half2float(b[k * s.n + j]), sum);
    }
    c[idx] = sum;
}

// Unswizzled shared-memory 1-stage GEMM (suffers shared-memory bank conflicts on ldmatrix column reads
// and stalls Tensor Cores waiting for global loads).
constexpr int BM = 128, BN = 128, BK = 16;
__global__ void unswizzled_smem_kernel(Shape s, const half* __restrict__ a, const half* __restrict__ b,
                                       float* __restrict__ c) {
    __shared__ alignas(16) half sa[BM][BK];
    __shared__ alignas(16) half sb[BK][BN];

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * BM;
    const int bn = static_cast<int>(blockIdx.x) * BN;
    const int wm = (warp >> 1) * 32;  // 4x2 warp grid = 8 warps -> each warp computes 32x64
    const int wn = (warp & 1) * 64;

    float acc[2][8][4] = {};

    for (int k0 = 0; k0 < s.k; k0 += BK) {
        // 256 threads load 128x16 = 2048 halves (8 halves/thread) and 16x128 = 2048 halves (8 halves/thread).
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
            const int r = wm + mi * 16 + (lane & 15);
            const int col = (lane >> 4) * 8;
            ptx::ldmatrix_x4(fa[mi], ptx::smem_u32(&sa[r][col]));
        }
#pragma unroll
        for (int ni = 0; ni < 4; ++ni) {
            std::uint32_t fb[4];
            const int kr = lane & 15;
            const int nc = wn + ni * 16 + (lane >> 4) * 8;
            ptx::ldmatrix_x4_trans(fb, ptx::smem_u32(&sb[kr][nc]));
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                const std::uint32_t b0[2] = {fb[0], fb[1]};
                const std::uint32_t b1[2] = {fb[2], fb[3]};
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

// Task 5 baseline: HONEST shared-memory tiled FP32 CUDA-core block-scaled FP8 GEMM
// (coalesced uint2 loads into smem, 2x2 register tiling, no Tensor Cores).
__global__ void fp8_tiled_cuda_kernel(Shape s, Fp8Blocks a, Fp8Blocks b, float* __restrict__ c) {
    constexpr int T = 32;
    __shared__ float sa[T][T + 1];
    __shared__ float sb[T][T + 1];
    const int tx = static_cast<int>(threadIdx.x);  // 0..15 -> 2 cols/thread
    const int ty = static_cast<int>(threadIdx.y);  // 0..15 -> 2 rows/thread
    const int tid = ty * 16 + tx;
    const int bm = static_cast<int>(blockIdx.y) * T;
    const int bn = static_cast<int>(blockIdx.x) * T;
    const int nblk = s.k / 32;

    float acc00 = 0.0f, acc01 = 0.0f, acc10 = 0.0f, acc11 = 0.0f;
    const int r0 = ty * 2, r1 = r0 + 1;
    const int c0 = tx * 2, c1 = c0 + 1;

    for (int blk = 0; blk < nblk; ++blk) {
        const int kb = blk * 32;
        // 256 threads load 32x32 = 1024 bytes (4 bytes/thread via uint32) for A and B^T.
        const int lr = tid >> 3;
        const int lc = (tid & 7) * 4;
        const std::uint32_t wa = *reinterpret_cast<const std::uint32_t*>(&a.values[(bm + lr) * s.k + kb + lc]);
        const std::uint32_t wb = *reinterpret_cast<const std::uint32_t*>(&b.values[(bn + lr) * s.k + kb + lc]);
        const std::uint8_t* pa = reinterpret_cast<const std::uint8_t*>(&wa);
        const std::uint8_t* pb = reinterpret_cast<const std::uint8_t*>(&wb);
#pragma unroll
        for (int t = 0; t < 4; ++t) {
            sa[lr][lc + t] = ptx::e4m3_to_float(pa[t]);
            sb[lr][lc + t] = ptx::e4m3_to_float(pb[t]);
        }
        __syncthreads();

        float d00 = 0.0f, d01 = 0.0f, d10 = 0.0f, d11 = 0.0f;
#pragma unroll
        for (int t = 0; t < 32; ++t) {
            const float a0 = sa[r0][t], a1 = sa[r1][t];
            const float b0 = sb[c0][t], b1 = sb[c1][t];
            d00 = fmaf(a0, b0, d00);
            d01 = fmaf(a0, b1, d01);
            d10 = fmaf(a1, b0, d10);
            d11 = fmaf(a1, b1, d11);
        }
        const float sa0 = a.scales[(bm + r0) * nblk + blk];
        const float sa1 = a.scales[(bm + r1) * nblk + blk];
        const float sb0 = b.scales[(bn + c0) * nblk + blk];
        const float sb1 = b.scales[(bn + c1) * nblk + blk];
        acc00 = fmaf(d00, sa0 * sb0, acc00);
        acc01 = fmaf(d01, sa0 * sb1, acc01);
        acc10 = fmaf(d10, sa1 * sb0, acc10);
        acc11 = fmaf(d11, sa1 * sb1, acc11);
        __syncthreads();
    }

    c[(bm + r0) * s.n + bn + c0] = acc00;
    c[(bm + r0) * s.n + bn + c1] = acc01;
    c[(bm + r1) * s.n + bn + c0] = acc10;
    c[(bm + r1) * s.n + bn + c1] = acc11;
}

// Task 6 baseline: HONEST unfused W4A16 GPU pipeline — (1) fast vectorized dequantize b_q4 -> b_fp16
// in global memory (writing 32 MB FP16), followed by (2) Tensor Core FP16 GEMM reading b_fp16 back!
__global__ void w4a16_dequant_to_fp16_kernel(int total_words, int words_k, int groups_k,
                                             const std::uint32_t* __restrict__ b_q4,
                                             const half* __restrict__ scales, uint4* __restrict__ b_fp16) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= total_words) return;
    const int row = idx / words_k;
    const int kw = idx - row * words_k;
    const std::uint32_t w = __ldg(b_q4 + idx);
    const half sc = __ldg(scales + row * groups_k + (kw >> 4));
    half h[8];
#pragma unroll
    for (int t = 0; t < 8; ++t) {
        const int q = static_cast<int>((w >> (4 * t)) & 0xFu) - 8;
        h[t] = __hmul(__int2half_rn(q), sc);
    }
    b_fp16[idx] = *reinterpret_cast<const uint4*>(h);
}

// Fast Tensor Core FP16 GEMM for A(M, K) * B^T(N, K) (used as stage 2 of unfused W4A16 baseline).
__global__ void w4a16_unfused_tc_gemm_kernel(Shape s, const half* __restrict__ a,
                                             const half* __restrict__ b_t, float* __restrict__ c) {
    constexpr int TBM = 16, TBN = 64, TBK = 32;
    __shared__ alignas(16) half sa[TBM][TBK];
    __shared__ alignas(16) half sb[TBN][TBK];  // B^T is row-major (N, K)

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * TBM;
    const int bn = static_cast<int>(blockIdx.x) * TBN;
    const int wn = warp * 16;

    float acc[2][4] = {};
    for (int k0 = 0; k0 < s.k; k0 += TBK) {
        if (tid < 64) {
            const int ar = tid >> 2, ac = tid & 3;
            *reinterpret_cast<uint4*>(&sa[ar][xor_swizzle_chunk(ar, ac, 4) * 8]) =
                *reinterpret_cast<const uint4*>(&a[(bm + ar) * s.k + k0 + ac * 8]);
        }
#pragma unroll
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 128;
            const int br = idx >> 2, bc = idx & 3;
            *reinterpret_cast<uint4*>(&sb[br][xor_swizzle_chunk(br, bc, 4) * 8]) =
                *reinterpret_cast<const uint4*>(&b_t[(bn + br) * s.k + k0 + bc * 8]);
        }
        __syncthreads();

#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            std::uint32_t fa[4], fb_all[4];
            const int ar = lane & 15;
            const int cc = ks * 2 + (lane >> 4);
            ptx::ldmatrix_x4(fa, ptx::smem_u32(&sa[ar][xor_swizzle_chunk(ar, cc, 4) * 8]));
            const int br = wn + (lane & 15);
            ptx::ldmatrix_x4(fb_all, ptx::smem_u32(&sb[br][xor_swizzle_chunk(br, cc, 4) * 8]));
            const std::uint32_t fb0[2] = {fb_all[0], fb_all[2]};
            const std::uint32_t fb1[2] = {fb_all[1], fb_all[3]};
            ptx::mma_m16n8k16(acc[0], fa, fb0);
            ptx::mma_m16n8k16(acc[1], fa, fb1);
        }
        __syncthreads();
    }

#pragma unroll
    for (int ni = 0; ni < 2; ++ni) {
        const int r = bm + (lane >> 2);
        const int col = bn + wn + ni * 8 + (lane & 3) * 2;
        *reinterpret_cast<float2*>(&c[r * s.n + col]) = float2{acc[ni][0], acc[ni][1]};
        *reinterpret_cast<float2*>(&c[(r + 8) * s.n + col]) = float2{acc[ni][2], acc[ni][3]};
    }
}

// Task 7 baseline: HONEST per-expert Tensor Core tiled GEMM (identical 16x64x32 XOR-swizzled
// ldmatrix + mma.sync tile to moe_grouped_gemm, launched once per expert after D2H offsets sync).
__global__ void single_expert_tc_kernel(int n, int k, const half* __restrict__ a,
                                        const half* __restrict__ b, float* __restrict__ c) {
    constexpr int EBM = 16, EBN = 64, EBK = 32;
    __shared__ alignas(16) half sa[EBM][EBK];
    __shared__ alignas(16) half sb[EBK][EBN];

    const int bm = static_cast<int>(blockIdx.y) * EBM;
    const int bn = static_cast<int>(blockIdx.x) * EBN;
    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int wn = warp * 16;

    float acc[2][4] = {};
    for (int k0 = 0; k0 < k; k0 += EBK) {
        if (tid < 64) {
            const int ar = tid >> 2, ac = tid & 3;
            *reinterpret_cast<uint4*>(&sa[ar][xor_swizzle_chunk(ar, ac, 4) * 8]) =
                *reinterpret_cast<const uint4*>(&a[static_cast<std::size_t>(bm + ar) * k + k0 + ac * 8]);
        }
#pragma unroll
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 128;
            const int br = idx >> 3, bc = idx & 7;
            *reinterpret_cast<uint4*>(&sb[br][xor_swizzle_chunk(br, bc, 8) * 8]) =
                *reinterpret_cast<const uint4*>(&b[static_cast<std::size_t>(k0 + br) * n + bn + bc * 8]);
        }
        __syncthreads();

#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            std::uint32_t fa[4], fb[4];
            const int ar = lane & 15;
            const int ac = ks * 2 + (lane >> 4);
            ptx::ldmatrix_x4(fa, ptx::smem_u32(&sa[ar][xor_swizzle_chunk(ar, ac, 4) * 8]));

            const int kr = ks * 16 + (lane & 15);
            const int bc = (wn >> 3) + (lane >> 4);
            ptx::ldmatrix_x4_trans(fb, ptx::smem_u32(&sb[kr][xor_swizzle_chunk(kr, bc, 8) * 8]));

            const std::uint32_t b0[2] = {fb[0], fb[1]};
            const std::uint32_t b1[2] = {fb[2], fb[3]};
            ptx::mma_m16n8k16(acc[0], fa, b0);
            ptx::mma_m16n8k16(acc[1], fa, b1);
        }
        __syncthreads();
    }

#pragma unroll
    for (int ni = 0; ni < 2; ++ni) {
        const int r = bm + (lane >> 2);
        const int col = bn + wn + ni * 8 + (lane & 3) * 2;
        *reinterpret_cast<float2*>(&c[static_cast<std::size_t>(r) * n + col]) =
            float2{acc[ni][0], acc[ni][1]};
        *reinterpret_cast<float2*>(&c[static_cast<std::size_t>(r + 8) * n + col]) =
            float2{acc[ni][2], acc[ni][3]};
    }
}

// Unfused data-parallel GEMM (1 CTA per 64x64 tile) + separate SwiGLU kernel (baseline for Task 8).
__global__ void dp_gemm_64x64_kernel(Shape s, const half* __restrict__ a, const half* __restrict__ b,
                                     float* __restrict__ c) {
    __shared__ alignas(16) half sa[64][32];
    __shared__ alignas(16) half sb[32][64];
    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int bm = static_cast<int>(blockIdx.y) * 64;
    const int bn = static_cast<int>(blockIdx.x) * 64;
    const int wm = (warp >> 2) * 32;  // 2x4 warps -> each warp 32x16
    const int wn = (warp & 3) * 16;

    float acc[2][2][4] = {};
    for (int k0 = 0; k0 < s.k; k0 += 32) {
        const int ar = tid >> 2, ac = (tid & 3) * 8;
        *reinterpret_cast<uint4*>(&sa[ar][ac]) =
            *reinterpret_cast<const uint4*>(&a[(bm + ar) * s.k + k0 + ac]);
        const int br = tid >> 3, bc = (tid & 7) * 8;
        *reinterpret_cast<uint4*>(&sb[br][bc]) =
            *reinterpret_cast<const uint4*>(&b[(k0 + br) * s.n + bn + bc]);
        __syncthreads();
#pragma unroll
        for (int ks = 0; ks < 32; ks += 16) {
            std::uint32_t fa[2][4], fb[4];
#pragma unroll
            for (int mi = 0; mi < 2; ++mi)
                ptx::ldmatrix_x4(fa[mi], ptx::smem_u32(&sa[wm + mi * 16 + (lane & 15)][ks + (lane >> 4) * 8]));
            ptx::ldmatrix_x4_trans(fb, ptx::smem_u32(&sb[ks + (lane & 15)][wn + (lane >> 4) * 8]));
            const std::uint32_t b0[2] = {fb[0], fb[1]}, b1[2] = {fb[2], fb[3]};
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
                ptx::mma_m16n8k16(acc[mi][0], fa[mi], b0);
                ptx::mma_m16n8k16(acc[mi][1], fa[mi], b1);
            }
        }
        __syncthreads();
    }
#pragma unroll
    for (int mi = 0; mi < 2; ++mi) {
#pragma unroll
        for (int q = 0; q < 2; ++q) {
            const int r = bm + wm + mi * 16 + (lane >> 2);
            const int col = bn + wn + q * 8 + (lane & 3) * 2;
            *reinterpret_cast<float2*>(&c[r * s.n + col]) = float2{acc[mi][q][0], acc[mi][q][1]};
            *reinterpret_cast<float2*>(&c[(r + 8) * s.n + col]) = float2{acc[mi][q][2], acc[mi][q][3]};
        }
    }
}

__global__ void swiglu_epilogue_kernel(int m, int n, const float* __restrict__ gate,
                                       const float* __restrict__ up, const float* __restrict__ bias_gate,
                                       const float* __restrict__ bias_up, float* __restrict__ c) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= m * n) return;
    const int j = idx % n;
    const float g = gate[idx] + bias_gate[j];
    const float u = up[idx] + bias_up[j];
    const float silu = g / (1.0f + expf(-g));
    c[idx] = silu * u;
}

}  // namespace

void gemm_naive(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) {
    cuda::launch(stream, cuda::distribute<256>(c.size()), naive_gemm_kernel, shape, a.data(), b.data(),
                 c.data());
}

void gemm_unswizzled_smem(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                          span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<256>(),
                                       cuda::grid_dims(dim3(shape.n / BN, shape.m / BM)));
    cuda::launch(stream, cfg, unswizzled_smem_kernel, shape, a.data(), b.data(), c.data());
}

void gemm_fp8_naive(cuda::stream_ref stream, Shape shape, Fp8Blocks a, Fp8Blocks b, span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<16, 16>(),
                                       cuda::grid_dims(dim3(shape.n / 32, shape.m / 32)));
    cuda::launch(stream, cfg, fp8_tiled_cuda_kernel, shape, a, b, c.data());
}

void gemm_w4a16_naive(cuda::stream_ref stream, Shape shape, span<const half> a,
                      span<const std::uint32_t> b_q4, span<const half> scales, span<float> c) {
    const std::size_t b_elems = static_cast<std::size_t>(shape.n) * static_cast<std::size_t>(shape.k);
    auto b_fp16 = cuda::make_device_buffer<half>(stream, stream.device(), b_elems, cuda::no_init);
    const int total_words = static_cast<int>(b_q4.size());
    cuda::launch(stream, cuda::distribute<256>(total_words), w4a16_dequant_to_fp16_kernel, total_words,
                 shape.k / 8, shape.k / 128, b_q4.data(), scales.data(),
                 reinterpret_cast<uint4*>(b_fp16.data()));
    const auto cfg = cuda::make_config(cuda::block_dims<128>(),
                                       cuda::grid_dims(dim3(shape.n / 64, shape.m / 16)));
    cuda::launch(stream, cfg, w4a16_unfused_tc_gemm_kernel, shape, a.data(), b_fp16.data(), c.data());
    stream.sync();
}

void moe_per_expert_launches(cuda::stream_ref stream, int num_experts, int /*total_m*/, int n, int k,
                             span<const half> a, span<const half> b, span<const int> offsets, span<float> c) {
    std::vector<int> h_off(static_cast<std::size_t>(num_experts + 1));
    cudaMemcpyAsync(h_off.data(), offsets.data(), h_off.size() * sizeof(int), cudaMemcpyDeviceToHost,
                    stream.get());
    stream.sync();
    for (int e = 0; e < num_experts; ++e) {
        const int r0 = h_off[static_cast<std::size_t>(e)];
        const int me = h_off[static_cast<std::size_t>(e + 1)] - r0;
        if (me <= 0) continue;
        const auto cfg = cuda::make_config(cuda::block_dims<128>(),
                                           cuda::grid_dims(dim3(n / 64, me / 16)));
        cuda::launch(stream, cfg, single_expert_tc_kernel, n, k,
                     a.data() + static_cast<std::size_t>(r0) * k,
                     b.data() + static_cast<std::size_t>(e) * k * n,
                     c.data() + static_cast<std::size_t>(r0) * n);
    }
}

void gemm_dp_swiglu_unfused(cuda::stream_ref stream, Shape shape, span<const half> a,
                            span<const half> b_gate, span<const half> b_up, span<const float> bias_gate,
                            span<const float> bias_up, span<float> c) {
    const std::size_t elems = static_cast<std::size_t>(shape.m) * static_cast<std::size_t>(shape.n);
    auto gate_buf = cuda::make_device_buffer<float>(stream, stream.device(), elems, cuda::no_init);
    auto up_buf = cuda::make_device_buffer<float>(stream, stream.device(), elems, cuda::no_init);
    const auto cfg = cuda::make_config(cuda::block_dims<256>(),
                                       cuda::grid_dims(dim3(shape.n / 64, shape.m / 64)));
    cuda::launch(stream, cfg, dp_gemm_64x64_kernel, shape, a.data(), b_gate.data(), gate_buf.data());
    cuda::launch(stream, cfg, dp_gemm_64x64_kernel, shape, a.data(), b_up.data(), up_buf.data());
    cuda::launch(stream, cuda::distribute<256>(elems), swiglu_epilogue_kernel, shape.m, shape.n,
                 gate_buf.data(), up_buf.data(), bias_gate.data(), bias_up.data(), c.data());
    stream.sync();
}

}  // namespace w55::baseline
