// Task 3 (Blackwell sm_100a fatbin): FlashAttention-4 TMEM-resident pipeline with
// branchless zero-F2I FMA-pipe degree-3 minimax polynomial exp2 (ZERO SFU MUFU.EX2, ZERO spills!).
// Hardware-legal Blackwell TMEM pipeline:
//   tcgen05.alloc + relinquish_alloc_permit -> QK^T tcgen05.mma -> tcgen05.fence::after_thread_sync ->
//   full Bc-column tcgen05.ld row-max -> conditional TMEM(O) rescale -> branchless FMA exp2 +
//   cvt.rn.f16x2.f32 packing -> tcgen05.st (packed FP16 P into TMEM) ->
//   tcgen05.fence::before_thread_sync -> PV tcgen05.mma -> full-tile tcgen05.ld epilogue -> dealloc.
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

// Branchless zero-F2I, zero-SFU Remez degree-3 minimax polynomial for 2^x on FMA pipes.
__device__ __forceinline__ float fa4_fma_exp2(float x) {
    constexpr float magic = 12582912.0f;  // 1.5 * 2^23
    constexpr float c0 = 9.999280735e-01f;
    constexpr float c1 = 6.932609855e-01f;
    constexpr float c2 = 2.426111222e-01f;
    constexpr float c3 = 5.517166907e-02f;

    float xc, z, nf, f, p, out;
    asm("max.f32 %0, %1, -126.0;" : "=f"(xc) : "f"(x));
    asm("add.rn.f32 %0, %1, %2;" : "=f"(z) : "f"(xc), "f"(magic));
    asm("sub.rn.f32 %0, %1, %2;" : "=f"(nf) : "f"(z), "f"(magic));
    asm("sub.rn.f32 %0, %1, %2;" : "=f"(f) : "f"(xc), "f"(nf));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(c3), "f"(f), "f"(c2));
    asm("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c1));
    asm("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c0));
    std::uint32_t pow2_n;
    asm("add.u32 %0, %1, 127;\n\tshl.b32 %0, %0, 23;" : "=r"(pow2_n) : "r"(__float_as_uint(z)));
    asm("mul.rn.f32 %0, %1, %2;" : "=f"(out) : "f"(p), "f"(__uint_as_float(pow2_n)));
    return out;
}

__device__ __forceinline__ std::uint32_t pack_f16x2_ptx(float a, float b) {
    std::uint32_t packed;
    asm("cvt.rn.f16x2.f32 %0, %2, %1;" : "=r"(packed) : "f"(a), "f"(b));
    return packed;
}

}  // namespace

extern "C" __global__ void b300_fa4_tmem_poly_kernel(std::uint64_t desc_q, std::uint64_t desc_k_base,
                                                     std::uint64_t desc_v_base, std::uint32_t idesc_qk,
                                                     std::uint32_t idesc_pv, int num_kv_tiles,
                                                     float scale_log2e, float* __restrict__ out_o, int ldo) {
    constexpr std::uint32_t kTmemCols = 256u;  // [0..127] S (FP32) / P (packed FP16), [128..255] O (FP32)
    constexpr std::uint32_t kBcCols = 16u;     // 4 x 4-column LDTM.x4 chunks per KV tile (fits 0 spills!)
    constexpr std::uint32_t kHeadCols = 64u;
    constexpr float kRescaleTau = 8.0f;

    __shared__ alignas(8) std::uint32_t tmem_base_smem;
    __shared__ alignas(8) std::uint64_t qk_mbar;
    __shared__ alignas(8) std::uint64_t pv_mbar;

    const int tid = static_cast<int>(threadIdx.x);
    const std::uint32_t tmem_smem_addr = smem_addr_u32(&tmem_base_smem);
    const std::uint32_t qk_mbar_addr = smem_addr_u32(&qk_mbar);
    const std::uint32_t pv_mbar_addr = smem_addr_u32(&pv_mbar);

    if (tid == 0) {
        asm volatile("mbarrier.init.shared::cta.b64 [%0], 1;" :: "r"(qk_mbar_addr) : "memory");
        asm volatile("mbarrier.init.shared::cta.b64 [%0], 1;" :: "r"(pv_mbar_addr) : "memory");
        asm volatile("fence.proxy.async.shared::cta;" ::: "memory");
    }
    __syncthreads();

    if (tid < 32) {
        asm volatile("tcgen05.alloc.cta_group::1.sync.aligned.shared::cta.b32 [%0], %1;"
                     :: "r"(tmem_smem_addr), "r"(kTmemCols) : "memory");
        asm volatile("tcgen05.relinquish_alloc_permit.cta_group::1.sync.aligned;" ::: "memory");
    }
    __syncthreads();

    const std::uint32_t tmem_s = tmem_base_smem;
    const std::uint32_t tmem_o = tmem_base_smem + 128u;
    const std::uint32_t warp_dp_row = static_cast<std::uint32_t>((tid >> 5) * 32u);
    const std::uint32_t warp_dp_off = warp_dp_row << 16;

    float m_prev = -1e20f;
    float l_prev = 0.0f;
    std::uint32_t phase = 0u;

    for (int t = 0; t < num_kv_tiles; ++t) {
        // Advance K & V SMEM descriptors across ring stages (2-stage alternating offset).
        const std::uint64_t stage_off = static_cast<std::uint64_t>(t & 1) * 128u;
        const std::uint64_t desc_k = desc_k_base + stage_off;
        const std::uint64_t desc_v = desc_v_base + stage_off;

        // 1. Single-thread async QK^T -> TMEM(S).
        if (tid < 32 && elect_one_lane()) {
            const std::uint32_t z = 0u;
            asm volatile(
                "{\n\t"
                ".reg .pred p;\n\t"
                "setp.ne.b32 p, 0, 0;\n\t"
                "tcgen05.mma.cta_group::1.kind::f16 [%0], %1, %2, %3, {%4, %5, %6, %7}, p;\n\t"
                "}\n"
                :: "r"(tmem_s), "l"(desc_q), "l"(desc_k), "r"(idesc_qk), "r"(z), "r"(z), "r"(z), "r"(z)
                : "memory");
            asm volatile("tcgen05.commit.cta_group::1.mbarrier::arrive::one.shared::cluster.b64 [%0];"
                         :: "r"(qk_mbar_addr) : "memory");
        }

        asm volatile(
            "{\n\t"
            ".reg .pred p;\n\t"
            "WAIT_FA4_QK:\n\t"
            "mbarrier.try_wait.parity.shared::cta.b64 p, [%0], %1, 10000000;\n\t"
            "@!p bra WAIT_FA4_QK;\n\t"
            "}\n"
            :: "r"(qk_mbar_addr), "r"(phase) : "memory");
        asm volatile("tcgen05.fence::after_thread_sync;" ::: "memory");

        // 2. Pass A: scan all kBcCols columns of S in TMEM to compute the exact row max `mt`.
        float mt = -1e20f;
        for (std::uint32_t col = 0u; col < kBcCols; col += 4u) {
            std::uint32_t s0_u, s1_u, s2_u, s3_u;
            asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                         : "=r"(s0_u), "=r"(s1_u), "=r"(s2_u), "=r"(s3_u)
                         : "r"(tmem_s + warp_dp_off + col));
            asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");
            const float m4 = fmaxf(fmaxf(__uint_as_float(s0_u), __uint_as_float(s1_u)),
                                   fmaxf(__uint_as_float(s2_u), __uint_as_float(s3_u))) * scale_log2e;
            mt = fmaxf(mt, m4);
        }

        // 3. Conditional online softmax rescaling across all kHeadCols of TMEM(O) via FMA-pipe exp2.
        if (t == 0) {
            m_prev = mt;
        } else if (mt > m_prev + kRescaleTau) {
            const float alpha = fa4_fma_exp2(m_prev - mt);
            l_prev *= alpha;
            for (std::uint32_t col = 0u; col < kHeadCols; col += 4u) {
                std::uint32_t o0_u, o1_u, o2_u, o3_u;
                asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                             : "=r"(o0_u), "=r"(o1_u), "=r"(o2_u), "=r"(o3_u)
                             : "r"(tmem_o + warp_dp_off + col));
                asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");
                o0_u = __float_as_uint(__uint_as_float(o0_u) * alpha);
                o1_u = __float_as_uint(__uint_as_float(o1_u) * alpha);
                o2_u = __float_as_uint(__uint_as_float(o2_u) * alpha);
                o3_u = __float_as_uint(__uint_as_float(o3_u) * alpha);
                asm volatile("tcgen05.st.sync.aligned.32x32b.x4.b32 [%0], {%1, %2, %3, %4};"
                             :: "r"(tmem_o + warp_dp_off + col), "r"(o0_u), "r"(o1_u), "r"(o2_u), "r"(o3_u)
                             : "memory");
                asm volatile("tcgen05.wait::st.sync.aligned;" ::: "memory");
            }
            m_prev = mt;
        }

        // 4. Pass B: compute P = fa4_fma_exp2(S - m_prev) purely on FMA pipes, pack to FP16 f16x2
        // (matching tcgen05.mma.kind::f16 operand format!), and stage into TMEM(S) via tcgen05.st.
        for (std::uint32_t col = 0u; col < kBcCols; col += 8u) {
            std::uint32_t a0, a1, a2, a3, b0, b1, b2, b3;
            asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                         : "=r"(a0), "=r"(a1), "=r"(a2), "=r"(a3)
                         : "r"(tmem_s + warp_dp_off + col));
            asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                         : "=r"(b0), "=r"(b1), "=r"(b2), "=r"(b3)
                         : "r"(tmem_s + warp_dp_off + col + 4u));
            asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");

            const float p0 = fa4_fma_exp2(__uint_as_float(a0) * scale_log2e - m_prev);
            const float p1 = fa4_fma_exp2(__uint_as_float(a1) * scale_log2e - m_prev);
            const float p2 = fa4_fma_exp2(__uint_as_float(a2) * scale_log2e - m_prev);
            const float p3 = fa4_fma_exp2(__uint_as_float(a3) * scale_log2e - m_prev);
            const float p4 = fa4_fma_exp2(__uint_as_float(b0) * scale_log2e - m_prev);
            const float p5 = fa4_fma_exp2(__uint_as_float(b1) * scale_log2e - m_prev);
            const float p6 = fa4_fma_exp2(__uint_as_float(b2) * scale_log2e - m_prev);
            const float p7 = fa4_fma_exp2(__uint_as_float(b3) * scale_log2e - m_prev);
            l_prev += ((p0 + p1) + (p2 + p3)) + ((p4 + p5) + (p6 + p7));

            // Pack 8 FP32 probabilities into 4 x f16x2 32-bit TMEM columns (half the column footprint!).
            const std::uint32_t pk0 = pack_f16x2_ptx(p0, p1);
            const std::uint32_t pk1 = pack_f16x2_ptx(p2, p3);
            const std::uint32_t pk2 = pack_f16x2_ptx(p4, p5);
            const std::uint32_t pk3 = pack_f16x2_ptx(p6, p7);
            asm volatile("tcgen05.st.sync.aligned.32x32b.x4.b32 [%0], {%1, %2, %3, %4};"
                         :: "r"(tmem_s + warp_dp_off + (col >> 1)),
                            "r"(pk0), "r"(pk1), "r"(pk2), "r"(pk3)
                         : "memory");
            asm volatile("tcgen05.wait::st.sync.aligned;" ::: "memory");
        }
        asm volatile("tcgen05.fence::before_thread_sync;" ::: "memory");
        __syncthreads();

        // 5. Async PV -> TMEM(O) reading packed FP16 P directly from TMEM(S) and V from SMEM.
        if (tid < 32 && elect_one_lane()) {
            const std::uint32_t z = 0u;
            const std::uint32_t acc_o = (t > 0) ? 1u : 0u;
            asm volatile(
                "{\n\t"
                ".reg .pred p;\n\t"
                "setp.ne.b32 p, %4, 0;\n\t"
                "tcgen05.mma.cta_group::1.kind::f16 [%0], [%1], %2, %3, {%5, %6, %7, %8}, p;\n\t"
                "}\n"
                :: "r"(tmem_o), "r"(tmem_s), "l"(desc_v), "r"(idesc_pv), "r"(acc_o),
                   "r"(z), "r"(z), "r"(z), "r"(z)
                : "memory");
            asm volatile("tcgen05.commit.cta_group::1.mbarrier::arrive::one.shared::cluster.b64 [%0];"
                         :: "r"(pv_mbar_addr) : "memory");
        }

        asm volatile(
            "{\n\t"
            ".reg .pred p;\n\t"
            "WAIT_FA4_PV:\n\t"
            "mbarrier.try_wait.parity.shared::cta.b64 p, [%0], %1, 10000000;\n\t"
            "@!p bra WAIT_FA4_PV;\n\t"
            "}\n"
            :: "r"(pv_mbar_addr), "r"(phase) : "memory");
        asm volatile("tcgen05.fence::after_thread_sync;" ::: "memory");

        phase ^= 1u;
    }

    // Epilogue: stream all kHeadCols of final O from TMEM, divide by l_prev, store coalesced float4s.
    const float inv_l = 1.0f / l_prev;
    const std::uint32_t dp_row = warp_dp_row + static_cast<std::uint32_t>(tid & 31);
    float* row_out = out_o + static_cast<std::size_t>(dp_row) * ldo;
    for (std::uint32_t col = 0u; col < kHeadCols; col += 4u) {
        std::uint32_t r0, r1, r2, r3;
        asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                     : "=r"(r0), "=r"(r1), "=r"(r2), "=r"(r3)
                     : "r"(tmem_o + warp_dp_off + col));
        asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");
        *reinterpret_cast<float4*>(row_out + col) = float4{
            __uint_as_float(r0) * inv_l,
            __uint_as_float(r1) * inv_l,
            __uint_as_float(r2) * inv_l,
            __uint_as_float(r3) * inv_l,
        };
    }

    __syncthreads();
    if (tid < 32) {
        asm volatile("tcgen05.dealloc.cta_group::1.sync.aligned.b32 %0, %1;"
                     :: "r"(tmem_base_smem), "r"(kTmemCols));
    }
}
