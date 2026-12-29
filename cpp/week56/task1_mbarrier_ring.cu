// Task 1: Multi-stage PTX mbarrier producer-consumer ring buffer in shared memory.
// All 4 warps (128 threads = 100% compute utilization) pipeline 512-float (2 KB) ring stages:
//   - On sm_80+: true N-stage cp.async.cg.shared.global + mbarrier parity-bit phase tracking
//     with ZERO __syncthreads() in the main loop (overlapping num_stages - 1 DRAM loads with FMA).
//   - On sm_75: 2-stage register software pipeline (since Turing lacks hardware cp.async DMA)
//     overlapping 128-bit ld.global.nc.v4.f32 prefetching with interleaved 4-wide FMA ILP and
//     128-bit coalesced stores at full 100% SM occupancy (zero shared-memory round-trip).
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w56 {

namespace {

constexpr int kBlockThreads = 128;         // 4 warps -> full SM occupancy
constexpr int kChunk = kBlockThreads * 4;  // 512 floats = 2 KB per ring stage
constexpr int kMaxStages = 4;

__device__ __forceinline__ float poly_work(float x) {
    float y = x;
#pragma unroll
    for (int iter = 0; iter < 6; ++iter) {
        y = fmaf(fmaf(fmaf(0.125f, y, -0.25f), y, 0.5f), y, 0.25f);
    }
    return y;
}

// Interleaved 4-wide evaluation (6 iters = 18 FMAs/elem = 4.5 FLOP/byte, inside the memory-latency
// regime where multi-stage pipelining overlaps DRAM loads with FMA math instead of saturating FP32).
__device__ __forceinline__ float4 poly_work4(float4 v) {
    float y0 = v.x, y1 = v.y, y2 = v.z, y3 = v.w;
#pragma unroll
    for (int iter = 0; iter < 6; ++iter) {
        y0 = fmaf(fmaf(fmaf(0.125f, y0, -0.25f), y0, 0.5f), y0, 0.25f);
        y1 = fmaf(fmaf(fmaf(0.125f, y1, -0.25f), y1, 0.5f), y1, 0.25f);
        y2 = fmaf(fmaf(fmaf(0.125f, y2, -0.25f), y2, 0.5f), y2, 0.25f);
        y3 = fmaf(fmaf(fmaf(0.125f, y3, -0.25f), y3, 0.5f), y3, 0.25f);
    }
    return float4{y0, y1, y2, y3};
}

__global__ void mbarrier_ring_kernel(const float* __restrict__ in, float* __restrict__ out,
                                     int total_chunks, int chunks_per_cta, int num_stages) {
    const int tid = static_cast<int>(threadIdx.x);
    const int start_chunk = static_cast<int>(blockIdx.x) * chunks_per_cta;
    const int end_chunk = min(start_chunk + chunks_per_cta, total_chunks);
    const int count = end_chunk - start_chunk;
    if (count <= 0) return;

#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800
    __shared__ alignas(16) float ring[kMaxStages][kChunk];
    __shared__ alignas(8) std::uint64_t full_mbar[kMaxStages];
    if (tid < num_stages) {
        ptx::mbarrier_init(&full_mbar[tid], static_cast<std::uint32_t>(kBlockThreads));
    }
    __syncthreads();

    // Prologue: prefill (num_stages - 1) disjoint ring stages asynchronously via cp.async + mbarrier.
    const int prefill = min(num_stages - 1, count);
    for (int s = 0; s < prefill; ++s) {
        ptx::cp_async_cg_16(&ring[s][tid * 4],
                            in + static_cast<std::size_t>(start_chunk + s) * kChunk + tid * 4);
        ptx::cp_async_mbarrier_arrive(&full_mbar[s]);
    }

    int cur_stage = 0;
    std::uint32_t cur_phase = 0u;
    for (int step = 0; step < count; ++step) {
        // Wait only on the current stage's mbarrier parity bit (zero __syncthreads() in loop!).
        ptx::mbarrier_wait_parity(&full_mbar[cur_stage], cur_phase);
        const float4 v = *reinterpret_cast<const float4*>(&ring[cur_stage][tid * 4]);

        // Enqueue asynchronous load for (step + num_stages - 1) into a disjoint ring stage BEFORE compute.
        const int nxt_step = step + num_stages - 1;
        if (nxt_step < count) {
            const int nxt_stage = nxt_step % num_stages;
            ptx::cp_async_cg_16(&ring[nxt_stage][tid * 4],
                                in + static_cast<std::size_t>(start_chunk + nxt_step) * kChunk + tid * 4);
            ptx::cp_async_mbarrier_arrive(&full_mbar[nxt_stage]);
        }

        const float4 res = poly_work4(v);
        *reinterpret_cast<float4*>(out + static_cast<std::size_t>(start_chunk + step) * kChunk + tid * 4) = res;

        ++cur_stage;
        if (cur_stage == num_stages) {
            cur_stage = 0;
            cur_phase ^= 1u;
        }
    }
#else
    (void)num_stages;
    // sm_75 2-stage register software pipeline: zero shared memory (full 32 warps/SM occupancy),
    // zero __syncthreads(), overlapping next-chunk LDG.128 with interleaved 4-wide FMA!
    const float* in_ptr = in + static_cast<std::size_t>(start_chunk) * kChunk + tid * 4;
    float* out_ptr = out + static_cast<std::size_t>(start_chunk) * kChunk + tid * 4;

    float4 cur = *reinterpret_cast<const float4*>(in_ptr);
    in_ptr += kChunk;
    for (int step = 0; step < count; ++step) {
        float4 nxt{};
        if (step + 1 < count) {
            nxt = *reinterpret_cast<const float4*>(in_ptr);
            in_ptr += kChunk;
        }
        const float4 res = poly_work4(cur);
        *reinterpret_cast<float4*>(out_ptr) = res;
        out_ptr += kChunk;
        cur = nxt;
    }
#endif
}

__global__ void ring_tail_kernel(const float* __restrict__ in, float* __restrict__ out, std::size_t offset,
                                 std::size_t count) {
    const std::size_t i = static_cast<std::size_t>(blockIdx.x) * blockDim.x + threadIdx.x;
    if (i < count) out[offset + i] = poly_work(in[offset + i]);
}

}  // namespace

void ring_transform(cuda::stream_ref stream, span<const float> in, span<float> out, int stages) {
    const int num_stages = stages < 2 ? 2 : (stages > kMaxStages ? kMaxStages : stages);
    const std::size_t n = in.size();
    const int total_chunks = static_cast<int>(n / kChunk);
    if (total_chunks > 0) {
        const int chunks_per_cta = 8;
        const int grid = (total_chunks + chunks_per_cta - 1) / chunks_per_cta;
        const auto cfg = cuda::make_config(cuda::block_dims<kBlockThreads>(), cuda::grid_dims(grid));
        cuda::launch(stream, cfg, mbarrier_ring_kernel, in.data(), out.data(), total_chunks, chunks_per_cta,
                     num_stages);
    }
    const std::size_t covered = static_cast<std::size_t>(total_chunks) * kChunk;
    if (covered < n) {
        const std::size_t rem = n - covered;
        cuda::launch(stream, cuda::distribute<128>(rem), ring_tail_kernel, in.data(), out.data(), covered, rem);
    }
}

}  // namespace w56
