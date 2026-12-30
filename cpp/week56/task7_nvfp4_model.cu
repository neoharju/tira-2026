// Task 7 (local runnable model): 2-CTA cooperative NVFP4 cluster-partitioning model.
// Explicitly splits M tiles across CTA pairs (cta_rank 0 handles top half of M-cluster,
// cta_rank 1 handles bottom half) while sharing B columns, matching cta_group::2 semantics.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w56 {

namespace {

__global__ void nvfp4_cta2_model_kernel(Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c) {
    // Cluster geometry: 2 CTAs along M (each CTA covers 16 rows -> 32 rows per 2-CTA cluster) x 32 cols of B.
    const int cluster_m = static_cast<int>(blockIdx.y) >> 1;
    const int cta_rank = static_cast<int>(blockIdx.y) & 1;
    const int bm = cluster_m * 32 + cta_rank * 16;
    const int bn = static_cast<int>(blockIdx.x) * 32;

    const int lr = static_cast<int>(threadIdx.y);  // 0..15
    const int lc = static_cast<int>(threadIdx.x);  // 0..15 -> 2 cols per thread
    const int row = bm + lr;
    const int col0 = bn + lc * 2;
    const int col1 = col0 + 1;
    if (row >= shape.m || col1 >= shape.n) return;

    const int words_k = shape.k / 8;
    const int blocks_k = shape.k / 16;
    const float global_scale = 0.25f * a.tensor_scale * b_t.tensor_scale;
    const auto* a_u32 = reinterpret_cast<const std::uint32_t*>(a.packed.data());
    const auto* b_u32 = reinterpret_cast<const std::uint32_t*>(b_t.packed.data());

    float acc0 = 0.0f;
    float acc1 = 0.0f;
    for (int blk = 0; blk < blocks_k; ++blk) {
        int d0 = 0, d1 = 0;
#pragma unroll
        for (int w = 0; w < 2; ++w) {
            const std::uint32_t aw = a_u32[row * words_k + blk * 2 + w];
            const std::uint32_t bw0 = b_u32[col0 * words_k + blk * 2 + w];
            const std::uint32_t bw1 = b_u32[col1 * words_k + blk * 2 + w];
            const std::uint32_t a_lo = ptx::unpack_e2m1x4_s8x4(aw);
            const std::uint32_t a_hi = ptx::unpack_e2m1x4_s8x4(aw >> 16);
            d0 = ptx::dp4a_s8(a_lo, ptx::unpack_e2m1x4_s8x4(bw0), d0);
            d0 = ptx::dp4a_s8(a_hi, ptx::unpack_e2m1x4_s8x4(bw0 >> 16), d0);
            d1 = ptx::dp4a_s8(a_lo, ptx::unpack_e2m1x4_s8x4(bw1), d1);
            d1 = ptx::dp4a_s8(a_hi, ptx::unpack_e2m1x4_s8x4(bw1 >> 16), d1);
        }
        const float sa = decode_ue4m3(a.scales[row * blocks_k + blk]) * global_scale;
        acc0 = fmaf(static_cast<float>(d0), sa * decode_ue4m3(b_t.scales[col0 * blocks_k + blk]), acc0);
        acc1 = fmaf(static_cast<float>(d1), sa * decode_ue4m3(b_t.scales[col1 * blocks_k + blk]), acc1);
    }
    c[row * shape.n + col0] = acc0;
    c[row * shape.n + col1] = acc1;
}

}  // namespace

void nvfp4_cta2_model(cuda::stream_ref stream, Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c) {
    const auto cfg = cuda::make_config(cuda::block_dims<16, 16>(), cuda::grid_dims(dim3(shape.n / 32, shape.m / 16)));
    cuda::launch(stream, cfg, nvfp4_cta2_model_kernel, shape, a, b_t, c);
}

}  // namespace w56
