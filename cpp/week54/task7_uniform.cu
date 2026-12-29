// Task 7: Uniform datapath (UR) friendly invariant-hoisted batched dot product.
// One warp owns one row: the row base pointer, weights base pointer, and loop index k are
// warp-uniform (hoisted to UR0-UR63 via ULDC/UIADD3), while lanes stream coalesced float4s.
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

__global__ void uniform_batched_dot_kernel(int rows, int k4, const float4* __restrict__ matrix,
                                           const float4* __restrict__ weights, const float* __restrict__ bias,
                                           float* __restrict__ out) {
    const int warp_in_block = static_cast<int>(threadIdx.x >> 5);
    const int lane = static_cast<int>(threadIdx.x & 31u);
    const int row = static_cast<int>(blockIdx.x) * (static_cast<int>(blockDim.x) >> 5) + warp_in_block;
    if (row >= rows) return;

    // All three pointers and `k4` are warp-uniform (identical across all 32 lanes).
    const float4* row_base = matrix + static_cast<std::size_t>(row) * static_cast<std::size_t>(k4);
    const float4* w_base = weights;

    float acc = 0.0f;
    // Uniform loop induction variable `tile` advances by 32 float4s (= 128 floats = 512 bytes) per step.
    for (int tile = 0; tile < k4; tile += 32) {
        const int idx = tile + lane;
        if (idx < k4) {
            const uint4 raw_m = ptx::ld_global_nc_v4(row_base + idx);
            const uint4 raw_w = ptx::ld_global_nc_v4(w_base + idx);
            const float4 m = *reinterpret_cast<const float4*>(&raw_m);
            const float4 w = *reinterpret_cast<const float4*>(&raw_w);
            acc = fmaf(m.x, w.x, acc);
            acc = fmaf(m.y, w.y, acc);
            acc = fmaf(m.z, w.z, acc);
            acc = fmaf(m.w, w.w, acc);
        }
    }

#pragma unroll
    for (int off = 16; off > 0; off >>= 1) {
        acc += __shfl_xor_sync(0xffffffffu, acc, off);
    }

    if (lane == 0) {
        out[row] = acc + bias[row];
    }
}

}  // namespace

void uniform_batched_dot(cuda::stream_ref stream, int rows, int k, span<const float> matrix,
                         span<const float> weights, span<const float> bias, span<float> out) {
    // 8 warps (256 threads) per block, 1 warp per row.
    const int blocks = (rows + 7) / 8;
    cuda::launch(stream, cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(blocks)),
                 uniform_batched_dot_kernel, rows, k / 4, reinterpret_cast<const float4*>(matrix.data()),
                 reinterpret_cast<const float4*>(weights.data()), bias.data(), out.data());
}

}  // namespace w54
