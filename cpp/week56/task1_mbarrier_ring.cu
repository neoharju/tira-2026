// Task 1: PTX mbarrier producer-consumer ring buffer in shared memory.
// 4 warps (128 threads = 100% occupancy on Turing/Ampere/Ada):
//   - Warps 0..1 (64 producer threads) stream 256-float (1 KB) stages via 16-byte cp.async +
//     mbarrier parity-bit phase tracking on sm_80+ (disjoint uint4 ring slots on sm_75).
//   - Warps 2..3 (64 consumer threads) process 4 floats per thread and write coalesced float4s
//     with zero __syncthreads() inside the sm_80+ loop and 4x fewer barriers on sm_75.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w56 {

namespace {

constexpr int kChunk = 256;            // 256 floats = 1 KB per ring stage
constexpr int kMaxStages = 4;
[[maybe_unused]] constexpr int kProdThreads = 64;   // warps 0..1
[[maybe_unused]] constexpr int kConsThreads = 64;   // warps 2..3
constexpr int kBlockThreads = 128;     // 4 warps -> 100% SM occupancy

__device__ __forceinline__ float poly_work(float x) {
    float y = x;
#pragma unroll
    for (int iter = 0; iter < 24; ++iter) {
        y = fmaf(fmaf(fmaf(0.125f, y, -0.25f), y, 0.5f), y, 0.25f);
    }
    return y;
}

__global__ void mbarrier_ring_kernel(span<const float> in, span<float> out, int chunks_per_cta, int num_stages) {
    __shared__ alignas(16) float ring[kMaxStages][kChunk];
    const int tid = static_cast<int>(threadIdx.x);
    const int total_chunks = static_cast<int>(in.size()) / kChunk;
    const int start_chunk = static_cast<int>(blockIdx.x) * chunks_per_cta;
    const int end_chunk = min(start_chunk + chunks_per_cta, total_chunks);
    const int count = end_chunk - start_chunk;
    if (count <= 0) return;

#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
    __shared__ alignas(8) std::uint64_t full_mbar[kMaxStages];
    __shared__ alignas(8) std::uint64_t empty_mbar[kMaxStages];

    if (tid < num_stages) {
        ptx::mbarrier_init(&full_mbar[tid], static_cast<std::uint32_t>(kProdThreads));
        ptx::mbarrier_init(&empty_mbar[tid], static_cast<std::uint32_t>(kConsThreads));
    }
    __syncthreads();

    if (tid < kProdThreads) {
        // Producer warps 0..1: start with inverted parity = 1 because empty_mbar starts at phase 0.
        std::uint32_t empty_phase = 1u;
        int stage = 0;
        for (int step = 0; step < count; ++step) {
            ptx::mbarrier_wait_parity(&empty_mbar[stage], empty_phase);
            const float* src = &in[(start_chunk + step) * kChunk + tid * 4];
            ptx::cp_async_ca_16(&ring[stage][tid * 4], src);
            ptx::cp_async_mbarrier_arrive(&full_mbar[stage]);
            ++stage;
            if (stage == num_stages) {
                stage = 0;
                empty_phase ^= 1u;
            }
        }
    } else {
        // Consumer warps 2..3: each thread consumes 4 floats and writes a vectorized float4.
        const int cid = tid - kProdThreads;
        std::uint32_t full_phase = 0u;
        int stage = 0;
        for (int step = 0; step < count; ++step) {
            ptx::mbarrier_wait_parity(&full_mbar[stage], full_phase);
            const float4 v = *reinterpret_cast<const float4*>(&ring[stage][cid * 4]);
            ptx::mbarrier_arrive(&empty_mbar[stage]);
            const float4 res{poly_work(v.x), poly_work(v.y), poly_work(v.z), poly_work(v.w)};
            *reinterpret_cast<float4*>(&out[(start_chunk + step) * kChunk + cid * 4]) = res;
            ++stage;
            if (stage == num_stages) {
                stage = 0;
                full_phase ^= 1u;
            }
        }
    }
#else
    // sm_75 fallback: warps 0..1 prefetch next stage into a disjoint ring slot while warps 2..3
    // compute and store vectorized float4 outputs from the current slot (zero racecheck hazards).
    if (tid < kProdThreads) {
        *reinterpret_cast<uint4*>(&ring[0][tid * 4]) =
            *reinterpret_cast<const uint4*>(&in[start_chunk * kChunk + tid * 4]);
    }
    __syncthreads();

    int cur_stage = 0;
    for (int step = 0; step < count; ++step) {
        int next_stage = cur_stage + 1;
        if (next_stage == num_stages) next_stage = 0;

        if (tid < kProdThreads) {
            if (step + 1 < count) {
                *reinterpret_cast<uint4*>(&ring[next_stage][tid * 4]) =
                    *reinterpret_cast<const uint4*>(&in[(start_chunk + step + 1) * kChunk + tid * 4]);
            }
        } else {
            const int cid = tid - kProdThreads;
            const float4 v = *reinterpret_cast<const float4*>(&ring[cur_stage][cid * 4]);
            const float4 res{poly_work(v.x), poly_work(v.y), poly_work(v.z), poly_work(v.w)};
            *reinterpret_cast<float4*>(&out[(start_chunk + step) * kChunk + cid * 4]) = res;
        }
        __syncthreads();
        cur_stage = next_stage;
    }
#endif
}

}  // namespace

void ring_transform(cuda::stream_ref stream, span<const float> in, span<float> out, int stages) {
    const int num_stages = stages < 2 ? 2 : (stages > kMaxStages ? kMaxStages : stages);
    const int total_chunks = static_cast<int>(in.size()) / kChunk;
    const int chunks_per_cta = 16;
    const int grid = (total_chunks + chunks_per_cta - 1) / chunks_per_cta;
    const auto cfg = cuda::make_config(cuda::block_dims<kBlockThreads>(), cuda::grid_dims(grid));
    cuda::launch(stream, cfg, mbarrier_ring_kernel, in, out, chunks_per_cta, num_stages);
}

}  // namespace w56
