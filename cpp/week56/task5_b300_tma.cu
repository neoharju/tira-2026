// Task 5 (Blackwell sm_100a fatbin): TMA 2D bulk tensor copy with single-lane elect.sync
// and asynchronous transaction mbarrier (mbarrier.arrive.expect_tx + mbarrier.try_wait.parity).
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
                                                   float* __restrict__ out, int tile_col, int tile_row) {
    constexpr int kTileRows = 32;
    constexpr int kTileCols = 32;
    constexpr std::uint32_t kTxBytes = static_cast<std::uint32_t>(kTileRows * kTileCols * sizeof(float));

    __shared__ alignas(128) float smem_tile[kTileRows][kTileCols];
    __shared__ alignas(8) std::uint64_t tma_mbar;

    const std::uint32_t mbar_addr = smem_addr_u32(&tma_mbar);
    const std::uint32_t smem_addr = smem_addr_u32(smem_tile);
    const int tid = static_cast<int>(threadIdx.x);

    if (tid == 0) {
        asm volatile("mbarrier.init.shared::cta.b64 [%0], 1;" :: "r"(mbar_addr) : "memory");
    }
    __syncthreads();

    if (tid < 32 && elect_one_lane()) {
        asm volatile("mbarrier.arrive.expect_tx.shared::cta.b64 _, [%0], %1;"
                     :: "r"(mbar_addr), "r"(kTxBytes) : "memory");
        asm volatile(
            "cp.async.bulk.tensor.2d.shared::cta.global.mbarrier::complete_tx::bytes"
            " [%0], [%1, {%3, %4}], [%2];"
            :: "r"(smem_addr), "l"(&tmap), "r"(mbar_addr), "r"(tile_col), "r"(tile_row)
            : "memory");
    }

    asm volatile(
        "{\n\t"
        ".reg .pred p;\n\t"
        "WAIT_TMA_2D:\n\t"
        "mbarrier.try_wait.parity.shared::cta.b64 p, [%0], 0, 10000000;\n\t"
        "@!p bra WAIT_TMA_2D;\n\t"
        "}\n"
        :: "r"(mbar_addr) : "memory");

    // Cooperative writeback of the 32x32 tile (128 threads x 8 floats each).
    const int base = tid * 8;
    if (base < kTileRows * kTileCols) {
        const int r = base / kTileCols;
        const int c = base % kTileCols;
        *reinterpret_cast<float4*>(&out[base]) = *reinterpret_cast<const float4*>(&smem_tile[r][c]);
        *reinterpret_cast<float4*>(&out[base + 4]) = *reinterpret_cast<const float4*>(&smem_tile[r][c + 4]);
    }
}
