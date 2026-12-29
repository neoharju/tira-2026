// Task 3 (Blackwell sm_100a fatbin): FlashAttention-4 TMEM-resident pipeline with
// FMA-pipe degree-3 minimax polynomial exp2 (ZERO SFU MUFU.EX2 instructions, ZERO spills!).
// Stages QK^T -> TMEM (S) -> tcgen05.ld -> FMA Horner exp2 + conditional O rescaling ->
// tcgen05.st (P) -> PV tcgen05.mma -> TMEM (O) -> tcgen05.ld epilogue.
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

__device__ __forceinline__ float fa4_fma_exp2(float x) {
    x = x < -126.0f ? -126.0f : (x > 127.0f ? 127.0f : x);
    float nf;
    asm("cvt.rmi.f32.f32 %0, %1;" : "=f"(nf) : "f"(x));
    const float f = x - nf;
    int ni;
    asm("cvt.rzi.s32.f32 %0, %1;" : "=r"(ni) : "f"(nf));
    float p = 0.07826788f;
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(p), "f"(f), "f"(0.22630785f));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(p), "f"(f), "f"(0.69542427f));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(p), "f"(f), "f"(1.00000000f));
    const std::uint32_t pow2_n = static_cast<std::uint32_t>(ni + 127) << 23;
    return p * __uint_as_float(pow2_n);
}

}  // namespace

extern "C" __global__ void b300_fa4_tmem_poly_kernel(std::uint64_t desc_q, std::uint64_t desc_k,
                                                     std::uint64_t desc_v, std::uint32_t idesc_qk,
                                                     std::uint32_t idesc_pv, int num_kv_tiles,
                                                     float scale_log2e, float* __restrict__ out_o) {
    constexpr std::uint32_t kTmemCols = 256u;  // [0..127] S/P buffer, [128..255] O accumulator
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
    }
    __syncthreads();

    if (tid < 32) {
        asm volatile("tcgen05.alloc.cta_group::1.sync.aligned.shared::cta.b32 [%0], %1;"
                     :: "r"(tmem_smem_addr), "r"(kTmemCols) : "memory");
    }
    __syncthreads();

    const std::uint32_t tmem_s = tmem_base_smem;
    const std::uint32_t tmem_o = tmem_base_smem + 128u;
    const std::uint32_t warp_dp_off = static_cast<std::uint32_t>((tid >> 5) * 32u) << 16;

    float m_prev = -1e20f;
    float l_prev = 0.0f;
    std::uint32_t phase = 0u;

    for (int t = 0; t < num_kv_tiles; ++t) {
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

        // 2. Stream S from TMEM into registers via tcgen05.ld (LDTM.x4).
        std::uint32_t s0_u, s1_u, s2_u, s3_u;
        asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                     : "=r"(s0_u), "=r"(s1_u), "=r"(s2_u), "=r"(s3_u)
                     : "r"(tmem_s + warp_dp_off));
        asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");

        const float s0 = __uint_as_float(s0_u) * scale_log2e;
        const float s1 = __uint_as_float(s1_u) * scale_log2e;
        const float s2 = __uint_as_float(s2_u) * scale_log2e;
        const float s3 = __uint_as_float(s3_u) * scale_log2e;
        const float mt = fmaxf(fmaxf(s0, s1), fmaxf(s2, s3));

        // 3. Conditional online softmax rescaling in TMEM(O) using FMA-pipe polynomial exp2.
        if (t == 0) {
            m_prev = mt;
        } else if (mt > m_prev + kRescaleTau) {
            const float alpha = fa4_fma_exp2(m_prev - mt);
            l_prev *= alpha;
            std::uint32_t o0_u, o1_u, o2_u, o3_u;
            asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                         : "=r"(o0_u), "=r"(o1_u), "=r"(o2_u), "=r"(o3_u)
                         : "r"(tmem_o + warp_dp_off));
            asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");
            o0_u = __float_as_uint(__uint_as_float(o0_u) * alpha);
            o1_u = __float_as_uint(__uint_as_float(o1_u) * alpha);
            o2_u = __float_as_uint(__uint_as_float(o2_u) * alpha);
            o3_u = __float_as_uint(__uint_as_float(o3_u) * alpha);
            asm volatile("tcgen05.st.sync.aligned.32x32b.x4.b32 [%0], {%1, %2, %3, %4};"
                         :: "r"(tmem_o + warp_dp_off), "r"(o0_u), "r"(o1_u), "r"(o2_u), "r"(o3_u) : "memory");
            asm volatile("tcgen05.wait::st.sync.aligned;" ::: "memory");
            m_prev = mt;
        }

        // 4. Compute P = fa4_fma_exp2(S - m_prev) purely on FMA pipes, stage P into TMEM(S).
        const float p0 = fa4_fma_exp2(s0 - m_prev);
        const float p1 = fa4_fma_exp2(s1 - m_prev);
        const float p2 = fa4_fma_exp2(s2 - m_prev);
        const float p3 = fa4_fma_exp2(s3 - m_prev);
        l_prev += (p0 + p1) + (p2 + p3);

        asm volatile("tcgen05.st.sync.aligned.32x32b.x4.b32 [%0], {%1, %2, %3, %4};"
                     :: "r"(tmem_s + warp_dp_off),
                        "r"(__float_as_uint(p0)), "r"(__float_as_uint(p1)),
                        "r"(__float_as_uint(p2)), "r"(__float_as_uint(p3))
                     : "memory");
        asm volatile("tcgen05.wait::st.sync.aligned;" ::: "memory");
        __syncthreads();

        // 5. Async PV -> TMEM(O) reading P directly from TMEM(S) and V from SMEM.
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

        phase ^= 1u;
    }

    // Epilogue: load final O from TMEM, divide by l_prev, store out.
    std::uint32_t r0, r1, r2, r3;
    asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                 : "=r"(r0), "=r"(r1), "=r"(r2), "=r"(r3)
                 : "r"(tmem_o + warp_dp_off));
    asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");

    const float inv_l = 1.0f / l_prev;
    const int base = tid * 4;
    out_o[base + 0] = __uint_as_float(r0) * inv_l;
    out_o[base + 1] = __uint_as_float(r1) * inv_l;
    out_o[base + 2] = __uint_as_float(r2) * inv_l;
    out_o[base + 3] = __uint_as_float(r3) * inv_l;

    __syncthreads();
    if (tid < 32) {
        asm volatile("tcgen05.dealloc.cta_group::1.sync.aligned.b32 %0, %1;"
                     :: "r"(tmem_base_smem), "r"(kTmemCols));
    }
}
