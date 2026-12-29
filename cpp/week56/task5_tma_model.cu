// Task 5 (local runnable software model): exact TMA 2D tiled copy semantics —
// hardware zero-fill on out-of-bounds coordinates and optional 128B XOR swizzle addressing.
#include <cuda/launch>

#include "tasks.hpp"

namespace w56 {

namespace {

__global__ void tma_2d_model_kernel(Tma2dDesc desc, int tile_row, int tile_col,
                                    span<const float> global_src, span<float> tile_dst) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    const int total = desc.tile_rows * desc.tile_cols;
    if (idx >= total) return;

    const int lr = idx / desc.tile_cols;
    const int lc = idx % desc.tile_cols;
    const int gr = tile_row + lr;
    const int gc = tile_col + lc;

    float val = 0.0f;
    if (gr >= 0 && gr < desc.global_rows && gc >= 0 && gc < desc.global_cols) {
        val = global_src[static_cast<std::size_t>(gr) * desc.global_cols + gc];
    }

    int dst_col = lc;
    if (desc.swizzle_128b && desc.tile_cols >= 32) {
        // 128-byte swizzle operates on 16-byte (4-float) chunks across 8-chunk (128B) groups.
        const int chunk = lc >> 2;
        const int in_chunk = lc & 3;
        const int swz_chunk = chunk ^ (lr & 7);
        dst_col = (swz_chunk << 2) | in_chunk;
    }
    tile_dst[static_cast<std::size_t>(lr) * desc.tile_cols + dst_col] = val;
}

}  // namespace

void tma_2d_model_copy(cuda::stream_ref stream, Tma2dDesc desc, int tile_row, int tile_col,
                       span<const float> global_src, span<float> tile_dst) {
    const std::size_t total = static_cast<std::size_t>(desc.tile_rows) * desc.tile_cols;
    cuda::launch(stream, cuda::distribute<128>(total), tma_2d_model_kernel, desc, tile_row, tile_col, global_src,
                 tile_dst);
}

}  // namespace w56
