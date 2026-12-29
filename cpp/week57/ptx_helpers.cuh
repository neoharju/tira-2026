// Shared inline-PTX primitives for Week 57 (FlashAttention-4, FlashMLA, MPK & Capstone).
#pragma once
#include <cuda_fp16.h>

#include <cstdint>

namespace w57::ptx {

__device__ __forceinline__ std::uint32_t smem_u32(const void* ptr) {
    return static_cast<std::uint32_t>(__cvta_generic_to_shared(ptr));
}

__device__ __forceinline__ std::uint32_t pack_f16x2(float a, float b) {
    const __half2 h = __floats2half2_rn(a, b);
    return *reinterpret_cast<const std::uint32_t*>(&h);
}

__device__ __forceinline__ void mma_16x8x8_f16(float (&c)[4], const std::uint32_t (&a)[2], std::uint32_t b) {
    asm volatile(
        "mma.sync.aligned.m16n8k8.row.col.f32.f16.f16.f32 {%0,%1,%2,%3}, {%4,%5}, {%6}, {%0,%1,%2,%3};"
        : "+f"(c[0]), "+f"(c[1]), "+f"(c[2]), "+f"(c[3])
        : "r"(a[0]), "r"(a[1]), "r"(b));
}

__device__ __forceinline__ void ldmatrix_x2(std::uint32_t (&d)[2], const void* row) {
    asm volatile("ldmatrix.sync.aligned.m8n8.x2.shared.b16 {%0,%1}, [%2];"
                 : "=r"(d[0]), "=r"(d[1])
                 : "r"(smem_u32(row)));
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

__device__ __forceinline__ float ex2_approx(float x) {
    float y;
    asm("ex2.approx.ftz.f32 %0, %1;" : "=f"(y) : "f"(x));
    return y;
}

__device__ __forceinline__ float rsqrt_nr(float x) {
    float y;
    asm("rsqrt.approx.ftz.f32 %0, %1;" : "=f"(y) : "f"(x));
    // One Newton-Raphson refinement step brings 12-bit SFU estimate to full 24-bit FP32 accuracy.
    return y * fmaf(-0.5f * x, y * y, 1.5f);
}

// FlashAttention-4 branchless, zero-F2I, zero-SFU degree-3 Remez minimax Horner polynomial for 2^x:
// Uses IEEE-754 magic addition (1.5 * 2^23) to split x = n + f with f in [-0.5, 0.5] and builds 2^n
// directly in integer bits ((float_as_uint(z) + 127) << 23). Max relative error = 7.48e-5 (< 0.08 FP16 ULP).
__device__ __forceinline__ float fa4_poly_exp2(float x) {
    constexpr float magic = 12582912.0f;  // 1.5 * 2^23 == 0x4b400000
    constexpr float c0 = 9.999280735e-01f;
    constexpr float c1 = 6.932609855e-01f;
    constexpr float c2 = 2.426111222e-01f;
    constexpr float c3 = 5.517166907e-02f;

    float xc;
    asm("max.f32 %0, %1, -126.0;\n\t"
        "min.f32 %0, %0, 127.499;"
        : "=f"(xc)
        : "f"(x));
    float z, nf, f, p, out;
    asm("add.rn.f32 %0, %1, %2;" : "=f"(z) : "f"(xc), "f"(magic));
    asm("sub.rn.f32 %0, %1, %2;" : "=f"(nf) : "f"(z), "f"(magic));
    asm("sub.rn.f32 %0, %1, %2;" : "=f"(f) : "f"(xc), "f"(nf));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(c3), "f"(f), "f"(c2));
    asm("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c1));
    asm("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c0));
    std::uint32_t scale_bits;
    asm("add.u32 %0, %1, 127;\n\tshl.b32 %0, %0, 23;" : "=r"(scale_bits) : "r"(__float_as_uint(z)));
    asm("mul.rn.f32 %0, %1, %2;" : "=f"(out) : "f"(p), "f"(__uint_as_float(scale_bits)));
    return (x < -126.0f) ? 0.0f : out;
}

// Streamlined softmax-domain (x <= tau <= 16) variant: single lower clamp at -126.0f (where
// 2^-126 ~ 1.17e-38 vanishes in softmax sums), zero branches, zero F2I, zero MUFU.EX2.
__device__ __forceinline__ float fa4_poly_exp2_softmax(float x) {
    constexpr float magic = 12582912.0f;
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
    std::uint32_t scale_bits;
    asm("add.u32 %0, %1, 127;\n\tshl.b32 %0, %0, 23;" : "=r"(scale_bits) : "r"(__float_as_uint(z)));
    asm("mul.rn.f32 %0, %1, %2;" : "=f"(out) : "f"(p), "f"(__uint_as_float(scale_bits)));
    return out;
}

__device__ __forceinline__ float4 ldg_nc_v4(const float* ptr) {
    float4 v;
    asm("ld.global.nc.v4.f32 {%0, %1, %2, %3}, [%4];"
        : "=f"(v.x), "=f"(v.y), "=f"(v.z), "=f"(v.w)
        : "l"(ptr));
    return v;
}

__device__ __forceinline__ void st_cs_v4(float* ptr, float4 v) {
    asm volatile("st.global.cs.v4.f32 [%0], {%1, %2, %3, %4};"
                 :: "l"(ptr), "f"(v.x), "f"(v.y), "f"(v.z), "f"(v.w));
}

__device__ __forceinline__ void st_cs_u32(void* ptr, std::uint32_t v) {
    asm volatile("st.global.cs.u32 [%0], %1;" :: "l"(ptr), "r"(v));
}

__device__ __forceinline__ int ld_acquire_sys(const int* ptr) {
    int val;
    asm volatile("ld.acquire.sys.global.s32 %0, [%1];" : "=r"(val) : "l"(ptr) : "memory");
    return val;
}

__device__ __forceinline__ void st_release_sys(int* ptr, int val) {
    asm volatile("st.release.sys.global.s32 [%0], %1;" :: "l"(ptr), "r"(val) : "memory");
}

__device__ __forceinline__ int ld_relaxed_gpu(const int* ptr) {
    int val;
    asm volatile("ld.relaxed.gpu.global.s32 %0, [%1];" : "=r"(val) : "l"(ptr) : "memory");
    return val;
}

__device__ __forceinline__ int ld_acquire_gpu(const int* ptr) {
    int val;
    asm volatile("ld.acquire.gpu.global.s32 %0, [%1];" : "=r"(val) : "l"(ptr) : "memory");
    return val;
}

__device__ __forceinline__ void st_release_gpu(int* ptr, int val) {
    asm volatile("st.release.gpu.global.s32 [%0], %1;" :: "l"(ptr), "r"(val) : "memory");
}

__device__ __forceinline__ int atom_add_release_gpu(int* ptr, int inc) {
    int old;
    asm volatile("atom.release.gpu.global.add.s32 %0, [%1], %2;" : "=r"(old) : "l"(ptr), "r"(inc) : "memory");
    return old;
}

__device__ __forceinline__ void nanosleep_ns(std::uint32_t ns) {
    asm volatile("nanosleep.u32 %0;" :: "r"(ns));
}

}  // namespace w57::ptx
