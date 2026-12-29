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
#include <cuda/atomic>
#include <cuda/hierarchy>
#include <cuda/stream>
#include <cuda_runtime.h>
#include <stdexcept>

namespace w41 {

struct LaneCounts {
    std::uint64_t lanes, rounds;
};
static __device__ LaneCounts lane_counts;  // each .cu file has its own

// Each warp that comes here adds the number of its lanes that are here together, and 1 for the round.
// Internal linkage matches the per-TU `lane_counts` symbol so multi-TU builds do not violate the ODR.
static __device__ inline void count_lanes() {
    const unsigned here = __activemask();
    const bool first = (here & -here) == 1u << cuda::gpu_thread.rank(cuda::warp);
    if (first) {
        cuda::atomic_ref<std::uint64_t, cuda::thread_scope_device>{lane_counts.lanes}.fetch_add(
            static_cast<std::uint64_t>(__popc(here)), cuda::std::memory_order_relaxed);
        cuda::atomic_ref<std::uint64_t, cuda::thread_scope_device>{lane_counts.rounds}.fetch_add(
            1, cuda::std::memory_order_relaxed);
    }
}

// The share of the lanes that were in the rounds since the last call. It waits for the stream.
[[nodiscard]] static inline double busy_lanes_counted(cuda::stream_ref stream) {
    const auto check_cuda = [](cudaError_t error) {
        if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
    };
    LaneCounts counts{};
    static constexpr LaneCounts zero{};
    check_cuda(cudaMemcpyFromSymbolAsync(&counts, lane_counts, sizeof counts, 0, cudaMemcpyDeviceToHost, stream.get()));
    check_cuda(cudaMemcpyToSymbolAsync(lane_counts, &zero, sizeof zero, 0, cudaMemcpyHostToDevice, stream.get()));
    stream.sync();
    return counts.rounds == 0 ? 0.0 : static_cast<double>(counts.lanes) / (32.0 * static_cast<double>(counts.rounds));
}

}  // namespace w41
