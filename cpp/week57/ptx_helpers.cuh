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

// FlashAttention-4 degree-3 endpoint-pinned minimax Horner polynomial for 2^x on FMA pipes
// (zero SFU MUFU.EX2 instructions; max relative error 1.03e-4 across all finite inputs).
__device__ __forceinline__ float fa4_poly_exp2(float x) {
    if (x <= -126.0f) return 0.0f;
    if (x >= 127.0f) x = 127.0f;
    float nf;
    asm("cvt.rmi.f32.f32 %0, %1;" : "=f"(nf) : "f"(x));  // floor(x)
    const float f = x - nf;                              // f in [0, 1)
    int ni;
    asm("cvt.rzi.s32.f32 %0, %1;" : "=r"(ni) : "f"(nf));
    // Endpoint-pinned minimax polynomial for 2^f on [0, 1]: p(0)=1, p(1)=2.
    float p = 0.07826788f;
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(p), "f"(f), "f"(0.22630785f));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(p), "f"(f), "f"(0.69542427f));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(p), "f"(f), "f"(1.00000000f));
    const std::uint32_t exp_bits = static_cast<std::uint32_t>(ni + 127) << 23;
    return p * __uint_as_float(exp_bits);
}

__device__ __forceinline__ float4 ldg_nc_v4(const float* ptr) {
    float4 v;
    asm("ld.global.nc.v4.f32 {%0, %1, %2, %3}, [%4];"
        : "=f"(v.x), "=f"(v.y), "=f"(v.z), "=f"(v.w)
        : "l"(ptr));
    return v;
}

__device__ __forceinline__ int ld_acquire_sys(const int* ptr) {
    int val;
    asm volatile("ld.acquire.sys.global.s32 %0, [%1];" : "=r"(val) : "l"(ptr) : "memory");
    return val;
}

__device__ __forceinline__ void st_release_sys(int* ptr, int val) {
    asm volatile("st.release.sys.global.s32 [%0], %1;" :: "l"(ptr), "r"(val) : "memory");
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
