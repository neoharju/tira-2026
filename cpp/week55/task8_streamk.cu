// Task 8: Stream-K GEMM + fused bias/SwiGLU epilogue (SiLU(A*B_gate + b_gate) * (A*B_up + b_up)).
// Decomposes all (M_tiles * N_tiles * K_iters) uniformly across persistent CTAs so skinny LLM
// shapes saturate all SMs; split tiles synchronize via lock-free atom.acq_rel.gpu completion counters.
#include <cuda/buffer>
#include <cuda/launch>

#include <algorithm>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 64, BN = 64, BK = 32;

__device__ __forceinline__ float silu_f32(float x) { return x / (1.0f + __expf(-x)); }

__global__ void streamk_swiglu_kernel(Shape s, const half* __restrict__ a, const half* __restrict__ b_gate,
                                      const half* __restrict__ b_up, const float* __restrict__ bias_gate,
                                      const float* __restrict__ bias_up, float* __restrict__ c,
                                      float* __restrict__ part_gate, float* __restrict__ part_up,
                                      std::uint32_t* __restrict__ done_iters, int total_iters, int num_ctas) {
    // Union staging tiles (12 KB) with epilogue staging (16 KB) so CTA uses only 16 KB smem total!
    __shared__ union {
        struct {
            alignas(16) half sa[BM][BK];
            alignas(16) half sbg[BK][BN];
            alignas(16) half sbu[BK][BN];
        } tile;
        alignas(16) float out[BM][BN];
    } smem;
    auto& sa = smem.tile.sa;
    auto& sbg = smem.tile.sbg;
    auto& sbu = smem.tile.sbu;
    auto& smem_out = smem.out;
    __shared__ int tile_is_last;

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    // 8 warps arranged 2x4 -> each warp owns 32x16 (2 x 2 m16n8 tiles).
    const int wm = (warp >> 2) * 32;
    const int wn = (warp & 3) * 16;

    const int grid_n = s.n / BN;
    const int iters_per_tile = s.k / BK;

    const int cta_id = static_cast<int>(blockIdx.x);
    int iter = (cta_id * total_iters) / num_ctas;
    const int iter_end = ((cta_id + 1) * total_iters) / num_ctas;

    while (iter < iter_end) {
        const int tile_id = iter / iters_per_tile;
        const int k_begin = iter % iters_per_tile;
        const int tile_end_iter = (tile_id + 1) * iters_per_tile;
        const int iter_stop = (iter_end < tile_end_iter) ? iter_end : tile_end_iter;
        const int k_end = k_begin + (iter_stop - iter);
        const int my_iters = k_end - k_begin;

        const int tm = tile_id / grid_n;
        const int tn = tile_id % grid_n;
        const int bm = tm * BM;
        const int bn = tn * BN;

        float acc_g[2][2][4] = {};
        float acc_u[2][2][4] = {};

        for (int kt = k_begin; kt < k_end; ++kt) {
            const int k0 = kt * BK;
            // 256 threads load 64x32 A (256 chunks = 1/thread), 32x64 B_gate (1/thread), 32x64 B_up (1/thread).
            const int ar = tid >> 2, ac = tid & 3;
            const int ac_sw = xor_swizzle_chunk(ar, ac, 4);
            *reinterpret_cast<uint4*>(&sa[ar][ac_sw * 8]) =
                *reinterpret_cast<const uint4*>(&a[(bm + ar) * s.k + k0 + ac * 8]);

            const int br = tid >> 3, bc = tid & 7;
            const int bc_sw = xor_swizzle_chunk(br, bc, 8);
            *reinterpret_cast<uint4*>(&sbg[br][bc_sw * 8]) =
                *reinterpret_cast<const uint4*>(&b_gate[(k0 + br) * s.n + bn + bc * 8]);
            *reinterpret_cast<uint4*>(&sbu[br][bc_sw * 8]) =
                *reinterpret_cast<const uint4*>(&b_up[(k0 + br) * s.n + bn + bc * 8]);
            __syncthreads();

#pragma unroll
            for (int ks = 0; ks < 2; ++ks) {
                std::uint32_t fa[2][4];
#pragma unroll
                for (int mi = 0; mi < 2; ++mi) {
                    const int r = wm + mi * 16 + (lane & 15);
                    const int cc = ks * 2 + (lane >> 4);
                    ptx::ldmatrix_x4(fa[mi], ptx::smem_u32(&sa[r][xor_swizzle_chunk(r, cc, 4) * 8]));
                }
                const int kr = ks * 16 + (lane & 15);
                const int bc_l = (wn >> 3) + (lane >> 4);
                const int bc_lsw = xor_swizzle_chunk(kr, bc_l, 8);

                std::uint32_t fbg[4], fbu[4];
                ptx::ldmatrix_x4_trans(fbg, ptx::smem_u32(&sbg[kr][bc_lsw * 8]));
                ptx::ldmatrix_x4_trans(fbu, ptx::smem_u32(&sbu[kr][bc_lsw * 8]));

                const std::uint32_t bg0[2] = {fbg[0], fbg[1]}, bg1[2] = {fbg[2], fbg[3]};
                const std::uint32_t bu0[2] = {fbu[0], fbu[1]}, bu1[2] = {fbu[2], fbu[3]};
#pragma unroll
                for (int mi = 0; mi < 2; ++mi) {
                    ptx::mma_m16n8k16(acc_g[mi][0], fa[mi], bg0);
                    ptx::mma_m16n8k16(acc_g[mi][1], fa[mi], bg1);
                    ptx::mma_m16n8k16(acc_u[mi][0], fa[mi], bu0);
                    ptx::mma_m16n8k16(acc_u[mi][1], fa[mi], bu1);
                }
            }
            __syncthreads();
        }

        if (my_iters == iters_per_tile) {
            // Fast path: this CTA computed the entire tile -> fuse bias + SwiGLU in registers + smem st.v4!
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
#pragma unroll
                for (int q = 0; q < 2; ++q) {
                    const int lr = wm + mi * 16 + (lane >> 2);
                    const int lc = wn + q * 8 + (lane & 3) * 2;
                    const float bg0 = bias_gate[bn + lc], bg1 = bias_gate[bn + lc + 1];
                    const float bu0 = bias_up[bn + lc], bu1 = bias_up[bn + lc + 1];
                    smem_out[lr][lc] = silu_f32(acc_g[mi][q][0] + bg0) * (acc_u[mi][q][0] + bu0);
                    smem_out[lr][lc + 1] = silu_f32(acc_g[mi][q][1] + bg1) * (acc_u[mi][q][1] + bu1);
                    smem_out[lr + 8][lc] = silu_f32(acc_g[mi][q][2] + bg0) * (acc_u[mi][q][2] + bu0);
                    smem_out[lr + 8][lc + 1] = silu_f32(acc_g[mi][q][3] + bg1) * (acc_u[mi][q][3] + bu1);
                }
            }
            __syncthreads();
            // Coalesced 128-bit st.global.v4.u32 epilogue write (64*64/4 = 1024 float4s = 4 per thread).
#pragma unroll
            for (int p = 0; p < 4; ++p) {
                const int idx = tid + p * 256;
                const int r = idx >> 4;
                const int col4 = (idx & 15) * 4;
                const float4 v = *reinterpret_cast<const float4*>(&smem_out[r][col4]);
                ptx::st_global_v4_f32(&c[(bm + r) * s.n + bn + col4], v);
            }
            __syncthreads();
        } else {
            // Split-tile path: accumulate partial sums into workspace; last CTA applies fused SwiGLU.
            const std::size_t tile_off = static_cast<std::size_t>(tile_id) * BM * BN;
            float* pg = part_gate + tile_off;
            float* pu = part_up + tile_off;
#pragma unroll
            for (int mi = 0; mi < 2; ++mi) {
#pragma unroll
                for (int q = 0; q < 2; ++q) {
                    const int lr = wm + mi * 16 + (lane >> 2);
                    const int lc = wn + q * 8 + (lane & 3) * 2;
                    atomicAdd(&pg[lr * BN + lc], acc_g[mi][q][0]);
                    atomicAdd(&pg[lr * BN + lc + 1], acc_g[mi][q][1]);
                    atomicAdd(&pg[(lr + 8) * BN + lc], acc_g[mi][q][2]);
                    atomicAdd(&pg[(lr + 8) * BN + lc + 1], acc_g[mi][q][3]);

                    atomicAdd(&pu[lr * BN + lc], acc_u[mi][q][0]);
                    atomicAdd(&pu[lr * BN + lc + 1], acc_u[mi][q][1]);
                    atomicAdd(&pu[(lr + 8) * BN + lc], acc_u[mi][q][2]);
                    atomicAdd(&pu[(lr + 8) * BN + lc + 1], acc_u[mi][q][3]);
                }
            }
            __syncthreads();
            if (tid == 0) {
                const std::uint32_t prev =
                    ptx::atom_acq_rel_add_gpu(&done_iters[tile_id], static_cast<std::uint32_t>(my_iters));
                tile_is_last = (prev + static_cast<std::uint32_t>(my_iters) ==
                                static_cast<std::uint32_t>(iters_per_tile))
                                   ? 1
                                   : 0;
            }
            __syncthreads();
            if (tile_is_last) {
#pragma unroll
                for (int p = 0; p < 4; ++p) {
                    const int idx = tid + p * 256;
                    const int r = idx >> 4;
                    const int col4 = (idx & 15) * 4;
                    // Bypass L1 via .cg so all 256 threads observe L2-coherent partial sums written by peer CTAs.
                    const float4 gv = ptx::ld_global_cg_v4_f32(&pg[r * BN + col4]);
                    const float4 uv = ptx::ld_global_cg_v4_f32(&pu[r * BN + col4]);
                    const float4 bg = *reinterpret_cast<const float4*>(&bias_gate[bn + col4]);
                    const float4 bu = *reinterpret_cast<const float4*>(&bias_up[bn + col4]);
                    const float4 out4{
                        silu_f32(gv.x + bg.x) * (uv.x + bu.x),
                        silu_f32(gv.y + bg.y) * (uv.y + bu.y),
                        silu_f32(gv.z + bg.z) * (uv.z + bu.z),
                        silu_f32(gv.w + bg.w) * (uv.w + bu.w),
                    };
                    ptx::st_global_v4_f32(&c[(bm + r) * s.n + bn + col4], out4);
                }
            }
            __syncthreads();
        }

        iter = iter_stop;
    }
}

}  // namespace

void gemm_streamk_swiglu(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b_gate,
                         span<const half> b_up, span<const float> bias_gate, span<const float> bias_up,
                         span<float> c) {
    const int num_tiles = (shape.m / BM) * (shape.n / BN);
    const int iters_per_tile = shape.k / BK;
    const int total_iters = num_tiles * iters_per_tile;
    if (total_iters == 0) return;

    int sm_count = 30;
    cudaDeviceGetAttribute(&sm_count, cudaDevAttrMultiProcessorCount, 0);
    // Launch 2 CTAs/SM for full wave occupancy, capped at total_iters.
    const int num_ctas = std::min(sm_count * 2, total_iters);

    const std::size_t ws_elems = static_cast<std::size_t>(num_tiles) * BM * BN;
    auto part_gate = cuda::make_device_buffer<float>(stream, stream.device(), ws_elems, cuda::no_init);
    auto part_up = cuda::make_device_buffer<float>(stream, stream.device(), ws_elems, cuda::no_init);
    auto done_iters = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(),
                                                              static_cast<std::size_t>(num_tiles),
                                                              cuda::no_init);
    cudaMemsetAsync(part_gate.data(), 0, ws_elems * sizeof(float), stream.get());
    cudaMemsetAsync(part_up.data(), 0, ws_elems * sizeof(float), stream.get());
    cudaMemsetAsync(done_iters.data(), 0, static_cast<std::size_t>(num_tiles) * sizeof(std::uint32_t),
                    stream.get());

    const auto cfg = cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(num_ctas));
    cuda::launch(stream, cfg, streamk_swiglu_kernel, shape, a.data(), b_gate.data(), b_up.data(),
                 bias_gate.data(), bias_up.data(), c.data(), part_gate.data(), part_up.data(),
                 done_iters.data(), total_iters, num_ctas);
    stream.sync();
}

}  // namespace w55
