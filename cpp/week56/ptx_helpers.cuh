// Shared inline-PTX primitives for Week 56 across sm_75, sm_86, and sm_89.
#pragma once
#include <cuda_fp16.h>

#include <cstdint>

namespace w56::ptx {

__device__ __forceinline__ std::uint32_t smem_u32(const void* ptr) {
    return static_cast<std::uint32_t>(__cvta_generic_to_shared(ptr));
}

__device__ __forceinline__ void mma_16x8x8_f16(float (&c)[4], const std::uint32_t (&a)[2], std::uint32_t b) {
    asm volatile(
        "mma.sync.aligned.m16n8k8.row.col.f32.f16.f16.f32 {%0,%1,%2,%3}, {%4,%5}, {%6}, {%0,%1,%2,%3};"
        : "+f"(c[0]), "+f"(c[1]), "+f"(c[2]), "+f"(c[3])
        : "r"(a[0]), "r"(a[1]), "r"(b));
}

__device__ __forceinline__ void mma_8x8x16_s8(int (&c)[2], std::uint32_t a, std::uint32_t b) {
    asm volatile(
        "mma.sync.aligned.m8n8k16.row.col.s32.s8.s8.s32 {%0,%1}, {%2}, {%3}, {%0,%1};"
        : "+r"(c[0]), "+r"(c[1])
        : "r"(a), "r"(b));
}

__device__ __forceinline__ void ldmatrix_x4(std::uint32_t (&d)[4], const void* row) {
    asm volatile("ldmatrix.sync.aligned.m8n8.x4.shared.b16 {%0,%1,%2,%3}, [%4];"
                 : "=r"(d[0]), "=r"(d[1]), "=r"(d[2]), "=r"(d[3])
                 : "r"(smem_u32(row)));
}

__device__ __forceinline__ void ldmatrix_x4_trans(std::uint32_t (&d)[4], const void* row) {
    asm volatile("ldmatrix.sync.aligned.m8n8.x4.trans.shared.b16 {%0,%1,%2,%3}, [%4];"
                 : "=r"(d[0]), "=r"(d[1]), "=r"(d[2]), "=r"(d[3])
                 : "r"(smem_u32(row)));
}

// 3-input bitwise LUT (0xC0 = a & b, 0xEA = (a & b) | c, etc.)
template <int ImmLut>
__device__ __forceinline__ std::uint32_t lop3(std::uint32_t a, std::uint32_t b, std::uint32_t c) {
    std::uint32_t d;
    asm("lop3.b32 %0, %1, %2, %3, %4;" : "=r"(d) : "r"(a), "r"(b), "r"(c), "n"(ImmLut));
    return d;
}

__device__ __forceinline__ std::uint32_t prmt(std::uint32_t a, std::uint32_t b, std::uint32_t sel) {
    std::uint32_t d;
    asm("prmt.b32 %0, %1, %2, %3;" : "=r"(d) : "r"(a), "r"(b), "r"(sel));
    return d;
}

__device__ __forceinline__ int dp4a_s8(std::uint32_t a, std::uint32_t b, int acc) {
    int d;
    asm("dp4a.s32.s32 %0, %1, %2, %3;" : "=r"(d) : "r"(a), "r"(b), "r"(acc));
    return d;
}

// Unpacks 4 packed E2M1 nibbles (low 16 bits of word) into 4 signed int8 values scaled by 2
// (exact integers in {-12,-8,-6,-4,-3,-2,-1,0,1,2,3,4,6,8,12}) using branchless prmt.b32 + lop3.b32.
// 7 instructions, zero comparisons/branches, exact for all 16 E2M1 codes including -0.0 -> 0!
__device__ __forceinline__ std::uint32_t unpack_e2m1x4_s8x4(std::uint32_t packed16) {
    // 8 unsigned magnitudes scaled by 2: {0, 1, 2, 3} / {4, 6, 8, 12} and their exact negations.
    constexpr std::uint32_t pos_lo = 0x03020100u;
    constexpr std::uint32_t pos_hi = 0x0C080604u;
    constexpr std::uint32_t neg_lo = 0xFDFEFF00u;  // {-0=0x00, -1=0xFF, -2=0xFE, -3=0xFD}
    constexpr std::uint32_t neg_hi = 0xF4F8FAFCu;  // {-4=0xFC, -6=0xFA, -8=0xF8, -12=0xF4}

    const std::uint32_t sel = lop3<0xC0>(packed16, 0x7777u, 0u);  // 3-bit mag selectors
    const std::uint32_t pos = prmt(pos_lo, pos_hi, sel);
    const std::uint32_t neg = prmt(neg_lo, neg_hi, sel);
    // prmt with 0x80808080: nibble bit 3 == 0 -> 0x80, bit 3 == 1 -> sign-extend bit 7 -> 0xFF.
    const std::uint32_t sbytes = prmt(0x80808080u, 0x80808080u, packed16);
    const std::uint32_t smask = (sbytes & 0x01010101u) * 0xFFu;   // 0xFF for negative, 0x00 for positive
    // lop3 0xCA = (A & B) | (~A & C): select neg where smask==0xFF else pos.
    return lop3<0xCA>(smask, neg, pos);
}

__device__ __forceinline__ float4 ld_global_nc_v4_f32(const float* ptr) {
    float4 v;
    asm volatile("ld.global.nc.v4.f32 {%0,%1,%2,%3}, [%4];"
                 : "=f"(v.x), "=f"(v.y), "=f"(v.z), "=f"(v.w)
                 : "l"(ptr));
    return v;
}

__device__ __forceinline__ void st_global_cs_v4_f32(float* ptr, float4 v) {
    asm volatile("st.global.cs.v4.f32 [%0], {%1,%2,%3,%4};"
                 :: "l"(ptr), "f"(v.x), "f"(v.y), "f"(v.z), "f"(v.w));
}

#if defined(__CUDA_ARCH__) && __CUDA_ARCH__ >= 800

__device__ __forceinline__ void mbarrier_init(std::uint64_t* mbar, std::uint32_t count) {
    asm volatile("mbarrier.init.shared.b64 [%0], %1;" :: "r"(smem_u32(mbar)), "r"(count) : "memory");
}

__device__ __forceinline__ void mbarrier_arrive(std::uint64_t* mbar) {
    asm volatile("mbarrier.arrive.shared.b64 _, [%0];" :: "r"(smem_u32(mbar)) : "memory");
}

__device__ __forceinline__ void cp_async_ca_16(void* smem_dst, const void* gmem_src) {
    asm volatile("cp.async.ca.shared.global [%0], [%1], 16;" :: "r"(smem_u32(smem_dst)), "l"(gmem_src) : "memory");
}

__device__ __forceinline__ void cp_async_cg_16(void* smem_dst, const void* gmem_src) {
    asm volatile("cp.async.cg.shared.global [%0], [%1], 16;" :: "r"(smem_u32(smem_dst)), "l"(gmem_src) : "memory");
}

__device__ __forceinline__ void cp_async_mbarrier_arrive(std::uint64_t* mbar) {
    asm volatile("cp.async.mbarrier.arrive.shared.b64 [%0];" :: "r"(smem_u32(mbar)) : "memory");
}

__device__ __forceinline__ void mbarrier_wait_parity(std::uint64_t* mbar, std::uint32_t phase) {
    const std::uint32_t addr = smem_u32(mbar);
    asm volatile(
        "{\n\t"
        ".reg .pred p;\n\t"
        "WAIT_MBAR:\n\t"
        "mbarrier.test_wait.parity.shared.b64 p, [%0], %1;\n\t"
        "@!p bra WAIT_MBAR;\n\t"
        "}\n"
        :: "r"(addr), "r"(phase)
        : "memory");
}

#endif

}  // namespace w56::ptx
