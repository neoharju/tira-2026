// Task 2: Explicit PTX cache policies (.cg bypass L1, .cs/.L2::256B streaming loads & stores).
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

__global__ void gather_stream_ptx_kernel(const float* __restrict__ table, const int* __restrict__ indices,
                                         const float* __restrict__ scale, const float* __restrict__ residual,
                                         float* __restrict__ out, int n) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= n) return;
    // Streaming sequential arrays use .cs (+ .L2::256B prefetch on sm_80+);
    // scattered table gathers use .cg to bypass L1 (32B L2 sector instead of 128B L1 line).
    const int idx = ptx::ld_global_cs_i32(indices + i);
    const float tv = ptx::ld_global_cg(table + idx);
    const float sv = ptx::ld_global_cs_f32(scale + i);
    const float rv = ptx::ld_global_cs_f32(residual + i);
    ptx::st_global_cs_f32(out + i, fmaf(tv, sv, rv));
}

}  // namespace

void gather_stream_ptx(cuda::stream_ref stream, span<const float> table, span<const int> indices,
                       span<const float> scale, span<const float> residual, span<float> out) {
    const int n = static_cast<int>(out.size());
    cuda::launch(stream, cuda::distribute<256>(n), gather_stream_ptx_kernel, table.data(), indices.data(),
                 scale.data(), residual.data(), out.data(), n);
}

}  // namespace w54
