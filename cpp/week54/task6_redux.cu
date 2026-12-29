// Task 6: Hardware warp reductions (redux.sync.add/max on sm_80+, butterfly fallback on sm_75)
// and match.any.sync.b32 warp-coalesced atomic aggregation.
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

__global__ void warp_reduce_kernel(const int* __restrict__ in, int* __restrict__ out_sum,
                                   int* __restrict__ out_max, int n) {
    const int tid = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (tid >= n) return;
    const int v = in[tid];
    const int s = ptx::redux_add_s32(v);
    const int m = ptx::redux_max_s32(v);
    if ((tid & 31) == 0) {
        out_sum[tid >> 5] = s;
        out_max[tid >> 5] = m;
    }
}

__global__ void warp_match_aggregate_kernel(const int* __restrict__ keys, const int* __restrict__ vals,
                                            int* __restrict__ bins, int n) {
    const int tid = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (tid >= n) return;

    const std::uint32_t active = __activemask();
    const int lane = static_cast<int>(threadIdx.x & 31u);
    const int key = keys[tid];
    int acc = vals[tid];

    // Partition active lanes into equivalence classes sharing the same key in 1 instruction.
    const std::uint32_t peers = ptx::match_any_u32(active, static_cast<std::uint32_t>(key));
    const int rank = __popc(peers & ((1u << lane) - 1u));
    const int count = __popc(peers);

    // 5-step converged tree reduction within each key's peer bitmask (zero shared memory, zero divergence).
#pragma unroll
    for (int stride = 16; stride >= 1; stride >>= 1) {
        const bool take = (rank < stride) && (rank + stride < count);
        const int src = take ? static_cast<int>(__fns(peers, 0u, static_cast<std::uint32_t>(rank + stride + 1)))
                             : lane;
        const int other = __shfl_sync(active, acc, src);
        if (take) acc += other;
    }

    if (rank == 0) {
        atomicAdd(&bins[key], acc);
    }
}

}  // namespace

void warp_reduce_sum_max(cuda::stream_ref stream, span<const int> in, span<int> out_sum, span<int> out_max) {
    const int n = static_cast<int>(in.size());
    cuda::launch(stream, cuda::distribute<256>(n), warp_reduce_kernel, in.data(), out_sum.data(),
                 out_max.data(), n);
}

void warp_match_aggregate(cuda::stream_ref stream, span<const int> keys, span<const int> vals,
                          span<int> bins) {
    const int n = static_cast<int>(keys.size());
    cuda::launch(stream, cuda::distribute<256>(n), warp_match_aggregate_kernel, keys.data(), vals.data(),
                 bins.data(), n);
}

}  // namespace w54
