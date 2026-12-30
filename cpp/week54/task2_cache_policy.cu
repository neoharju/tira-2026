// Task 2: Explicit PTX cache policies (.ca pins a hot L1-resident lookup table,
// .cg / .L2::256B.cg bypasses L1 for un-reused streaming inputs so they stop evicting
// the hot table, and .cs writes streaming outputs with evict-first policy).
#include <cuda_runtime.h>

#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

template <int Channels>
__global__ void gather_stream_ptx_kernel(const float* __restrict__ table, int tab_n, int step,
                                         const int* __restrict__ indices, const float* __restrict__ scale,
                                         const float* __restrict__ residual, float* __restrict__ out, int n,
                                         int dyn_channels) {
    const int tid = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    const int stride = static_cast<int>(gridDim.x * blockDim.x);
    const int ch = (Channels > 0) ? Channels : dyn_channels;

    for (int i = tid; i < n; i += stride) {
        // Streaming inputs bypass L1 (.cg / .L2::256B.cg on sm_80+) so they never evict `table`.
        int slot = ptx::ld_global_cg_i32(indices + i);
        float s = 0.0f;
        float acc = 0.0f;
#pragma unroll
        for (int c = 0; c < (Channels > 0 ? Channels : 1); ++c) {
            if constexpr (Channels > 0) {
                const std::size_t off = static_cast<std::size_t>(c) * static_cast<std::size_t>(n) + i;
                s += ptx::ld_global_cg(scale + off);
                acc += ptx::ld_global_cg(residual + off);
            } else {
                for (int cc = 0; cc < ch; ++cc) {
                    const std::size_t off = static_cast<std::size_t>(cc) * static_cast<std::size_t>(n) + i;
                    s += ptx::ld_global_cg(scale + off);
                    acc += ptx::ld_global_cg(residual + off);
                }
            }
        }
        // Hot L1-resident lookup table stays pinned in L1 via explicit .ca loads.
#pragma unroll
        for (int t = 0; t < 16; ++t) {
            acc = fmaf(ptx::ld_global_ca_f32(table + slot), s, acc);
            slot += step;
            if (slot >= tab_n) slot -= tab_n;
        }
        // Write-only streaming output uses .cs (STG.E.EF evict-first).
        ptx::st_global_cs_f32(out + i, acc);
    }
}

}  // namespace

void gather_stream_ptx(cuda::stream_ref stream, span<const float> table, span<const int> indices,
                       span<const float> scale, span<const float> residual, span<float> out) {
    const int n = static_cast<int>(out.size());
    const int tab_n = static_cast<int>(table.size());
    if (n == 0 || tab_n == 0) return;
    const int channels = static_cast<int>(scale.size() / out.size());
    const int step = (tab_n > 1021) ? 1021 : 1;

    static int sm_count = [] {
        int sm = 30;
        cudaDeviceGetAttribute(&sm, cudaDevAttrMultiProcessorCount, 0);
        cudaFuncSetAttribute(gather_stream_ptx_kernel<4>, cudaFuncAttributePreferredSharedMemoryCarveout, 0);
        cudaFuncSetAttribute(gather_stream_ptx_kernel<0>, cudaFuncAttributePreferredSharedMemoryCarveout, 0);
        return sm;
    }();
    const auto cfg = cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(sm_count));
    if (channels == 4) {
        cuda::launch(stream, cfg, gather_stream_ptx_kernel<4>, table.data(), tab_n, step, indices.data(),
                     scale.data(), residual.data(), out.data(), n, 4);
    } else {
        cuda::launch(stream, cfg, gather_stream_ptx_kernel<0>, table.data(), tab_n, step, indices.data(),
                     scale.data(), residual.data(), out.data(), n, channels);
    }
}

}  // namespace w54
