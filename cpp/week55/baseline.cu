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

__global__ void fp8_naive_kernel(Shape s, Fp8Blocks a, Fp8Blocks b, float* __restrict__ c) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= s.m * s.n) return;
    const int i = idx / s.n, j = idx % s.n;
    const int nblk = s.k / 32;
    float total = 0.0f;
    for (int blk = 0; blk < nblk; ++blk) {
        float part = 0.0f;
        const int base_a = i * s.k + blk * 32;
        const int base_b = j * s.k + blk * 32;
        for (int t = 0; t < 32; ++t) {
            part = fmaf(ptx::e4m3_to_float(a.values[base_a + t]), ptx::e4m3_to_float(b.values[base_b + t]),
                        part);
        }
        total = fmaf(part, a.scales[i * nblk + blk] * b.scales[j * nblk + blk], total);
    }
    c[idx] = total;
}

__global__ void w4a16_naive_kernel(Shape s, const half* __restrict__ a, const std::uint32_t* __restrict__ b_q4,
                                   const half* __restrict__ scales, float* __restrict__ c) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= s.m * s.n) return;
    const int i = idx / s.n, j = idx % s.n;
    const int words_k = s.k / 8;
    const int groups_k = s.k / 128;
    float sum = 0.0f;
    for (int kw = 0; kw < words_k; ++kw) {
        const std::uint32_t w = b_q4[j * words_k + kw];
        const half sc = scales[j * groups_k + (kw / 16)];
#pragma unroll
        for (int t = 0; t < 8; ++t) {
            const int q = static_cast<int>((w >> (4 * t)) & 0xFu) - 8;
            const half bv = __hmul(__int2half_rn(q), sc);
            sum = fmaf(__half2float(a[i * s.k + kw * 8 + t]), __half2float(bv), sum);
        }
    }
    c[idx] = sum;
}

// Per-expert tiled GEMM kernel launched once per expert (baseline for Task 7).
__global__ void single_expert_kernel(int m, int n, int k, const half* __restrict__ a,
                                     const half* __restrict__ b, float* __restrict__ c) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= m * n) return;
    const int i = idx / n, j = idx % n;
    float sum = 0.0f;
    for (int p = 0; p < k; ++p) {
        sum = fmaf(__half2float(a[i * k + p]), __half2float(b[p * n + j]), sum);
    }
    c[idx] = sum;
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
    cuda::launch(stream, cuda::distribute<256>(c.size()), fp8_naive_kernel, shape, a, b, c.data());
}

void gemm_w4a16_naive(cuda::stream_ref stream, Shape shape, span<const half> a,
                      span<const std::uint32_t> b_q4, span<const half> scales, span<float> c) {
    cuda::launch(stream, cuda::distribute<256>(c.size()), w4a16_naive_kernel, shape, a.data(), b_q4.data(),
                 scales.data(), c.data());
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
        const std::size_t elems = static_cast<std::size_t>(me) * static_cast<std::size_t>(n);
        cuda::launch(stream, cuda::distribute<256>(elems), single_expert_kernel, me, n, k,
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
