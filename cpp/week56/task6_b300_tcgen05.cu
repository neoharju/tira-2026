// Task 6 (Blackwell sm_100a fatbin): Single-thread asynchronous tcgen05.mma + 256 KB TMEM GEMM.
// Full hardware-legal lifecycle:
//   tcgen05.alloc.cta_group::1 -> tcgen05.relinquish_alloc_permit ->
//   K-loop of tcgen05.mma.cta_group::1.kind::f16 -> tcgen05.commit ->
//   mbarrier.try_wait.parity -> tcgen05.fence::after_thread_sync ->
//   full-tile 128-column tcgen05.ld epilogue -> tcgen05.dealloc.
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

extern "C" __global__ void b300_tcgen05_gemm_kernel(std::uint64_t desc_a_base, std::uint64_t desc_b_base,
                                                    std::uint32_t idesc, int k_steps,
                                                    float* __restrict__ out_c, int ldc) {
    constexpr std::uint32_t kTmemCols = 128u;
    __shared__ alignas(8) std::uint32_t tmem_base_smem;
    __shared__ alignas(8) std::uint64_t mma_mbar;

    const int tid = static_cast<int>(threadIdx.x);
    const std::uint32_t tmem_smem_addr = smem_addr_u32(&tmem_base_smem);
    const std::uint32_t mbar_addr = smem_addr_u32(&mma_mbar);

    if (tid == 0) {
        asm volatile("mbarrier.init.shared::cta.b64 [%0], 1;" :: "r"(mbar_addr) : "memory");
        asm volatile("fence.proxy.async.shared::cta;" ::: "memory");
    }
    __syncthreads();

    // Warp 0 allocates 128 columns of Tensor Memory (128 DP rows x 128 cols x 4B = 64 KB of TMEM)
    // and relinquishes its alloc permit so co-resident CTAs on the SM may allocate TMEM immediately.
    if (tid < 32) {
        asm volatile("tcgen05.alloc.cta_group::1.sync.aligned.shared::cta.b32 [%0], %1;"
                     :: "r"(tmem_smem_addr), "r"(kTmemCols) : "memory");
        asm volatile("tcgen05.relinquish_alloc_permit.cta_group::1.sync.aligned;" ::: "memory");
    }
    __syncthreads();

    const std::uint32_t tmem_c = tmem_base_smem;

    // A single elected thread issues the entire asynchronous K-loop of 5th-gen Tensor Core MMAs.
    // Advancing SMEM start address field bits [13:0] by +2 steps by 2 * 16B = 32B (= 16 FP16 K-elems).
    if (tid < 32 && elect_one_lane()) {
        const std::uint32_t m0 = 0u, m1 = 0u, m2 = 0u, m3 = 0u;
        for (int ks = 0; ks < k_steps; ++ks) {
            const std::uint64_t da = desc_a_base + static_cast<std::uint64_t>(ks) * 2u;
            const std::uint64_t db = desc_b_base + static_cast<std::uint64_t>(ks) * 2u;
            const std::uint32_t accumulate = (ks > 0) ? 1u : 0u;
            asm volatile(
                "{\n\t"
                ".reg .pred p;\n\t"
                "setp.ne.b32 p, %4, 0;\n\t"
                "tcgen05.mma.cta_group::1.kind::f16 [%0], %1, %2, %3, {%5, %6, %7, %8}, p;\n\t"
                "}\n"
                :: "r"(tmem_c), "l"(da), "l"(db), "r"(idesc), "r"(accumulate),
                   "r"(m0), "r"(m1), "r"(m2), "r"(m3)
                : "memory");
        }
        asm volatile("tcgen05.commit.cta_group::1.mbarrier::arrive::one.shared::cluster.b64 [%0];"
                     :: "r"(mbar_addr) : "memory");
    }

    // All 4 epilogue warps wait for the single mbarrier completion signal, then order async TMEM writes.
    asm volatile(
        "{\n\t"
        ".reg .pred p;\n\t"
        "WAIT_TCGEN05:\n\t"
        "mbarrier.try_wait.parity.shared::cta.b64 p, [%0], 0, 10000000;\n\t"
        "@!p bra WAIT_TCGEN05;\n\t"
        "}\n"
        :: "r"(mbar_addr) : "memory");
    asm volatile("tcgen05.fence::after_thread_sync;" ::: "memory");

    // Full-tile epilogue: 4 warps cover all 128 DP rows (32 rows/warp), streaming all 128 columns
    // out of TMEM in 4-column float4 chunks via tcgen05.ld (LDTM.x4 in SASS).
    const std::uint32_t warp_dp_row = static_cast<std::uint32_t>((tid >> 5) * 32u);
    const std::uint32_t dp_row = warp_dp_row + static_cast<std::uint32_t>(tid & 31);
    const std::uint32_t lane_tmem_base = tmem_c + (warp_dp_row << 16);
    float* row_out = out_c + static_cast<std::size_t>(dp_row) * ldc;

    for (std::uint32_t col = 0u; col < kTmemCols; col += 4u) {
        std::uint32_t r0, r1, r2, r3;
        asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                     : "=r"(r0), "=r"(r1), "=r"(r2), "=r"(r3)
                     : "r"(lane_tmem_base + col));
        asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");
        *reinterpret_cast<float4*>(row_out + col) =
            float4{__uint_as_float(r0), __uint_as_float(r1), __uint_as_float(r2), __uint_as_float(r3)};
    }

    __syncthreads();
    if (tid < 32) {
        asm volatile("tcgen05.dealloc.cta_group::1.sync.aligned.b32 %0, %1;"
                     :: "r"(tmem_c), "r"(kTmemCols));
    }
}
