// Task 7 (Blackwell Ultra B300 sm_103a fatbin): Hardware e2m1x2 quantization +
// 2-CTA cooperative (cta_group::2) block-scaled NVFP4 (block16, ue4m3) and
// MXFP4 (block32, ue8m0) tcgen05.mma kernels.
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

// Hardware Blackwell FP32 -> packed e2m1x2 quantizer (emits F2FP.SATFINITE.E2M1.F32 in SASS).
extern "C" __global__ void b300_quantize_e2m1x2_kernel(const float* __restrict__ in,
                                                       std::uint8_t* __restrict__ out,
                                                       float inv_scale, int n) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x) * 2;
    if (idx + 1 >= n) return;
    const float a = in[idx] * inv_scale;
    const float b = in[idx + 1] * inv_scale;
    std::uint16_t packed = 0;
    asm volatile(
        "{\n\t"
        ".reg .b8 q;\n\t"
        "cvt.rn.satfinite.e2m1x2.f32 q, %1, %2;\n\t"
        "cvt.u16.u8 %0, q;\n\t"
        "}\n"
        : "=h"(packed)
        : "f"(b), "f"(a));
    out[idx >> 1] = static_cast<std::uint8_t>(packed);
}

// B300 2-CTA cooperative NVFP4 (block16, ue4m3 scales) tcgen05.mma kernel.
extern "C" __global__ void b300_tcgen05_nvfp4_cta2_kernel(std::uint64_t desc_a, std::uint64_t desc_b,
                                                          std::uint32_t idesc, std::uint32_t sfa_tmem,
                                                          std::uint32_t sfb_tmem, int k_steps,
                                                          float* __restrict__ out_c) {
    constexpr std::uint32_t kTmemCols = 128u;
    __shared__ alignas(8) std::uint32_t tmem_base_smem;
    __shared__ alignas(8) std::uint64_t mma_mbar;

    const int tid = static_cast<int>(threadIdx.x);
    const std::uint32_t tmem_smem_addr = smem_addr_u32(&tmem_base_smem);
    const std::uint32_t mbar_addr = smem_addr_u32(&mma_mbar);

    if (tid == 0) {
        asm volatile("mbarrier.init.shared::cta.b64 [%0], 1;" :: "r"(mbar_addr) : "memory");
    }
    __syncthreads();

    if (tid < 32) {
        asm volatile("tcgen05.alloc.cta_group::2.sync.aligned.shared::cta.b32 [%0], %1;"
                     :: "r"(tmem_smem_addr), "r"(kTmemCols) : "memory");
    }
    __syncthreads();

    const std::uint32_t tmem_c = tmem_base_smem;

    if (tid < 32 && elect_one_lane()) {
        for (int ks = 0; ks < k_steps; ++ks) {
            const std::uint32_t accumulate = (ks > 0) ? 1u : 0u;
            asm volatile(
                "{\n\t"
                ".reg .pred p;\n\t"
                "setp.ne.b32 p, %4, 0;\n\t"
                "tcgen05.mma.cta_group::2.kind::mxf4nvf4.block_scale.block16 [%0], %1, %2, %3, [%5], [%6], p;\n\t"
                "}\n"
                :: "r"(tmem_c), "l"(desc_a), "l"(desc_b), "r"(idesc), "r"(accumulate),
                   "r"(sfa_tmem), "r"(sfb_tmem)
                : "memory");
        }
        asm volatile("tcgen05.commit.cta_group::2.mbarrier::arrive::one.shared::cluster.b64 [%0];"
                     :: "r"(mbar_addr) : "memory");
    }

    asm volatile(
        "{\n\t"
        ".reg .pred p;\n\t"
        "WAIT_NVFP4:\n\t"
        "mbarrier.try_wait.parity.shared::cta.b64 p, [%0], 0, 10000000;\n\t"
        "@!p bra WAIT_NVFP4;\n\t"
        "}\n"
        :: "r"(mbar_addr) : "memory");

    std::uint32_t r0, r1, r2, r3;
    asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                 : "=r"(r0), "=r"(r1), "=r"(r2), "=r"(r3)
                 : "r"(tmem_c));
    asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");

    const int base = tid * 4;
    out_c[base + 0] = __uint_as_float(r0);
    out_c[base + 1] = __uint_as_float(r1);
    out_c[base + 2] = __uint_as_float(r2);
    out_c[base + 3] = __uint_as_float(r3);

    __syncthreads();
    if (tid < 32) {
        asm volatile("tcgen05.dealloc.cta_group::2.sync.aligned.b32 %0, %1;"
                     :: "r"(tmem_c), "r"(kTmemCols));
    }
}

// B300 2-CTA cooperative MXFP4 (block32, ue8m0 scales) tcgen05.mma kernel.
extern "C" __global__ void b300_tcgen05_mxfp4_cta2_kernel(std::uint64_t desc_a, std::uint64_t desc_b,
                                                          std::uint32_t idesc, std::uint32_t sfa_tmem,
                                                          std::uint32_t sfb_tmem, float* __restrict__ out_c) {
    constexpr std::uint32_t kTmemCols = 128u;
    __shared__ alignas(8) std::uint32_t tmem_base_smem;
    __shared__ alignas(8) std::uint64_t mma_mbar;

    const int tid = static_cast<int>(threadIdx.x);
    const std::uint32_t tmem_smem_addr = smem_addr_u32(&tmem_base_smem);
    const std::uint32_t mbar_addr = smem_addr_u32(&mma_mbar);

    if (tid == 0) {
        asm volatile("mbarrier.init.shared::cta.b64 [%0], 1;" :: "r"(mbar_addr) : "memory");
    }
    __syncthreads();

    if (tid < 32) {
        asm volatile("tcgen05.alloc.cta_group::2.sync.aligned.shared::cta.b32 [%0], %1;"
                     :: "r"(tmem_smem_addr), "r"(kTmemCols) : "memory");
    }
    __syncthreads();

    const std::uint32_t tmem_c = tmem_base_smem;

    if (tid < 32 && elect_one_lane()) {
        asm volatile(
            "{\n\t"
            ".reg .pred p;\n\t"
            "setp.ne.b32 p, 0, 0;\n\t"
            "tcgen05.mma.cta_group::2.kind::mxf4nvf4.block_scale.block32 [%0], %1, %2, %3, [%4], [%5], p;\n\t"
            "}\n"
            :: "r"(tmem_c), "l"(desc_a), "l"(desc_b), "r"(idesc), "r"(sfa_tmem), "r"(sfb_tmem)
            : "memory");
        asm volatile("tcgen05.commit.cta_group::2.mbarrier::arrive::one.shared::cluster.b64 [%0];"
                     :: "r"(mbar_addr) : "memory");
    }

    asm volatile(
        "{\n\t"
        ".reg .pred p;\n\t"
        "WAIT_MXFP4:\n\t"
        "mbarrier.try_wait.parity.shared::cta.b64 p, [%0], 0, 10000000;\n\t"
        "@!p bra WAIT_MXFP4;\n\t"
        "}\n"
        :: "r"(mbar_addr) : "memory");

    std::uint32_t r0, r1, r2, r3;
    asm volatile("tcgen05.ld.sync.aligned.32x32b.x4.b32 {%0, %1, %2, %3}, [%4];"
                 : "=r"(r0), "=r"(r1), "=r"(r2), "=r"(r3)
                 : "r"(tmem_c));
    asm volatile("tcgen05.wait::ld.sync.aligned;" ::: "memory");

    out_c[tid * 4 + 0] = __uint_as_float(r0);
    out_c[tid * 4 + 1] = __uint_as_float(r1);
    out_c[tid * 4 + 2] = __uint_as_float(r2);
    out_c[tid * 4 + 3] = __uint_as_float(r3);

    __syncthreads();
    if (tid < 32) {
        asm volatile("tcgen05.dealloc.cta_group::2.sync.aligned.b32 %0, %1;"
                     :: "r"(tmem_c), "r"(kTmemCols));
    }
}
