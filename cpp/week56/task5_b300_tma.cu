// Task 5 (Blackwell sm_100a fatbin): 2-stage pipelined TMA 2D bulk tensor copy with
// single-lane elect.sync, fence.proxy.async.shared::cta, and parity-tracked transaction mbarriers
// (mbarrier.arrive.expect_tx + cp.async.bulk.tensor.2d + mbarrier.try_wait.parity).
#include <cuda.h>

#include <cstdint>

namespace {

__device__ __forceinline__ std::uint32_t smem_addr_u32(const void* ptr) {
    return static_cast<std::uint32_t>(__cvta_generic_to_shared(ptr));
}

__device__ __forceinline__ std::uint32_t elect_one_lane() {
    std::uint32_t pred = 0;
    asm volatile(
        "{\n\t"
        ".reg .b32 rx;\n\t"
        ".reg .pred px;\n\t"
        "elect.sync rx|px, 0xffffffff;\n\t"
        "selp.b32 %0, 1, 0, px;\n\t"
        "}\n"
        : "=r"(pred));
    return pred;
}

}  // namespace

extern "C" __global__ void b300_tma_2d_copy_kernel(const __grid_constant__ CUtensorMap tmap,
                                                   float* __restrict__ out, int tile_col, int tile_row,
                                                   int num_tiles) {
    constexpr int kStages = 2;
    constexpr int kTileRows = 32;
    constexpr int kTileCols = 32;
    constexpr int kTileElems = kTileRows * kTileCols;
    constexpr std::uint32_t kTxBytes = static_cast<std::uint32_t>(kTileElems * sizeof(float));

    __shared__ alignas(128) float smem_tile[kStages][kTileRows][kTileCols];
    __shared__ alignas(8) std::uint64_t tma_mbar[kStages];

    const int tid = static_cast<int>(threadIdx.x);
    if (tid == 0) {
#pragma unroll
        for (int s = 0; s < kStages; ++s) {
            asm volatile("mbarrier.init.shared::cta.b64 [%0], 1;" :: "r"(smem_addr_u32(&tma_mbar[s])) : "memory");
        }
        // Make generic-proxy mbarrier.init visible to the async TMA proxy before first bulk issue.
        asm volatile("fence.proxy.async.shared::cta;" ::: "memory");
    }
    __syncthreads();

    auto issue_tma_stage = [&](int stage, int t_idx) {
        const std::uint32_t mbar_addr = smem_addr_u32(&tma_mbar[stage]);
        const std::uint32_t smem_addr = smem_addr_u32(smem_tile[stage]);
        const int col_coord = tile_col + t_idx * kTileCols;
        asm volatile("mbarrier.arrive.expect_tx.shared::cta.b64 _, [%0], %1;"
                     :: "r"(mbar_addr), "r"(kTxBytes) : "memory");
        asm volatile(
            "cp.async.bulk.tensor.2d.shared::cta.global.mbarrier::complete_tx::bytes"
            " [%0], [%1, {%3, %4}], [%2];"
            :: "r"(smem_addr), "l"(&tmap), "r"(mbar_addr), "r"(col_coord), "r"(tile_row)
            : "memory");
    };

    // Prologue: kick off stage 0 asynchronously via a single elected lane.
    if (num_tiles > 0 && tid < 32 && elect_one_lane()) {
        issue_tma_stage(0, 0);
    }

    std::uint32_t phase = 0u;
    for (int t = 0; t < num_tiles; ++t) {
        const int cur = t & 1;
        const int nxt = cur ^ 1;

        // Overlap next tile's TMA transfer into the disjoint stage while we consume `cur`.
        if (t + 1 < num_tiles && tid < 32 && elect_one_lane()) {
            issue_tma_stage(nxt, t + 1);
        }

        const std::uint32_t cur_mbar = smem_addr_u32(&tma_mbar[cur]);
        asm volatile(
            "{\n\t"
            ".reg .pred p;\n\t"
            "WAIT_TMA_2D:\n\t"
            "mbarrier.try_wait.parity.shared::cta.b64 p, [%0], %1, 10000000;\n\t"
            "@!p bra WAIT_TMA_2D;\n\t"
            "}\n"
            :: "r"(cur_mbar), "r"(phase) : "memory");

        // Cooperative writeback of the 32x32 tile (128 threads x 8 floats via 2 float4s).
        const int base = tid * 8;
        if (base < kTileElems) {
            const int r = base / kTileCols;
            const int c = base % kTileCols;
            float* dst = out + static_cast<std::size_t>(t) * kTileElems + base;
            *reinterpret_cast<float4*>(dst) = *reinterpret_cast<const float4*>(&smem_tile[cur][r][c]);
            *reinterpret_cast<float4*>(dst + 4) = *reinterpret_cast<const float4*>(&smem_tile[cur][r][c + 4]);
        }
        __syncthreads();
        if (cur == kStages - 1) phase ^= 1u;
    }
}
