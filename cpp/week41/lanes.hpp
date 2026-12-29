// Counts how many lanes of a warp work together. Only for .cu files.
//
//     while (...) {
//         count_lanes();              // in the loop that you want to look at
//         ...
//     }
//
//     cuda::launch(...);
//     std::println("{:.3f}", busy_lanes_counted(stream));   // 1.0: all 32 lanes were in each round
//
// The counting is slow. Remove it before you measure times.
#pragma once
#include <cstdint>
#include <cuda/algorithm>
#include <cuda/stream>
#include <cuda_runtime.h>
#include <stdexcept>

namespace w41 {

struct LaneCounts {
    unsigned long long lanes, rounds;
};
static __device__ LaneCounts lane_counts;  // each .cu file has its own

// Each warp that comes here adds the number of its lanes that are here together, and 1 for the round.
__device__ inline void count_lanes() {
    const unsigned here = __activemask();
    const bool first = (here & -here) == 1u << cuda::gpu_thread.rank(cuda::warp);
    if (first) {
        atomicAdd(&lane_counts.lanes, __popc(here));
        atomicAdd(&lane_counts.rounds, 1);
    }
}

// The share of the lanes that were in the rounds since the last call. It waits for the stream.
inline double busy_lanes_counted(cuda::stream_ref stream) {
    const auto check_cuda = [](cudaError_t error) {
        if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
    };
    LaneCounts counts{}, zero{};
    check_cuda(cudaMemcpyFromSymbolAsync(&counts, lane_counts, sizeof counts, 0, cudaMemcpyDeviceToHost, stream.get()));
    stream.sync();
    check_cuda(cudaMemcpyToSymbolAsync(lane_counts, &zero, sizeof zero, 0, cudaMemcpyHostToDevice, stream.get()));
    stream.sync();
    return counts.rounds == 0 ? 0 : static_cast<double>(counts.lanes) / (32.0 * static_cast<double>(counts.rounds));
}

}  // namespace w41
