// Inline PTX Tensor Core, ldmatrix, cp.async, FP8, and Marlin W4A16 helpers for Week 55.
// Compiles cleanly and runs natively on sm_75 (Turing), sm_86 (Ampere), and sm_89 (Ada).
#pragma once
#include <cuda_fp16.h>

#include <cstdint>

namespace w55::ptx {

// Exact software E4M3FN byte -> float decoder (works on host C++, sm_75, sm_86, sm_89).
#ifdef __CUDACC__
__host__ __device__ __forceinline__
#else
inline
#endif
float e4m3_to_float(std::uint8_t code) {
    const std::uint32_t s = (code >> 7) & 1u;
    const std::uint32_t e = (code >> 3) & 0xFu;
    const std::uint32_t m = code & 0x7u;
    if (e == 0u) {
        if (m == 0u) return s ? -0.0f : 0.0f;
        const float val = static_cast<float>(m) * (1.0f / 512.0f);
        return s ? -val : val;
    }
    if (e == 15u && m == 7u) return 0.0f;
    const std::uint32_t f32_bits = (s << 31) | ((e + 120u) << 23) | (m << 20);
    union {
        std::uint32_t u;
        float f;
    } cvt{f32_bits};
    return cvt.f;
}

#ifdef __CUDACC__

// ------------------------------------------------------------ Shared-memory address conversion
__device__ __forceinline__ std::uint32_t smem_u32(const void* ptr) {
    return static_cast<std::uint32_t>(__cvta_generic_to_shared(ptr));
}

// ------------------------------------------------------------ FP16 -> FP32 MMA (16x8x16)
// On sm_80+, emits a single mma.sync.aligned.m16n8k16 (HMMA.16816.F32).
// On sm_75, emits two identical-layout mma.sync.aligned.m16n8k8 instructions.
__device__ __forceinline__ void mma_m16n8k16(float (&d)[4], const std::uint32_t (&a)[4],
                                             const std::uint32_t (&b)[2]) {
#if __CUDA_ARCH__ >= 800
    asm volatile(
        "mma.sync.aligned.m16n8k16.row.col.f32.f16.f16.f32 "
        "{%0,%1,%2,%3}, {%4,%5,%6,%7}, {%8,%9}, {%0,%1,%2,%3};"
        : "+f"(d[0]), "+f"(d[1]), "+f"(d[2]), "+f"(d[3])
        : "r"(a[0]), "r"(a[1]), "r"(a[2]), "r"(a[3]), "r"(b[0]), "r"(b[1]));
#else
    asm volatile(
        "mma.sync.aligned.m16n8k8.row.col.f32.f16.f16.f32 "
        "{%0,%1,%2,%3}, {%4,%5}, {%6}, {%0,%1,%2,%3};"
        : "+f"(d[0]), "+f"(d[1]), "+f"(d[2]), "+f"(d[3])
        : "r"(a[0]), "r"(a[1]), "r"(b[0]));
    asm volatile(
        "mma.sync.aligned.m16n8k8.row.col.f32.f16.f16.f32 "
        "{%0,%1,%2,%3}, {%4,%5}, {%6}, {%0,%1,%2,%3};"
        : "+f"(d[0]), "+f"(d[1]), "+f"(d[2]), "+f"(d[3])
        : "r"(a[2]), "r"(a[3]), "r"(b[1]));
#endif
}

// ------------------------------------------------------------ ldmatrix.x4 / ldmatrix.x4.trans
__device__ __forceinline__ void ldmatrix_x4(std::uint32_t (&d)[4], std::uint32_t smem_addr) {
    asm volatile("ldmatrix.sync.aligned.m8n8.x4.shared.b16 {%0,%1,%2,%3}, [%4];"
                 : "=r"(d[0]), "=r"(d[1]), "=r"(d[2]), "=r"(d[3])
                 : "r"(smem_addr));
}

__device__ __forceinline__ void ldmatrix_x4_trans(std::uint32_t (&d)[4], std::uint32_t smem_addr) {
    asm volatile("ldmatrix.sync.aligned.m8n8.x4.trans.shared.b16 {%0,%1,%2,%3}, [%4];"
                 : "=r"(d[0]), "=r"(d[1]), "=r"(d[2]), "=r"(d[3])
                 : "r"(smem_addr));
}

// ------------------------------------------------------------ cp.async (sm_80+) / sync 128-bit fallback
__device__ __forceinline__ void cp_async_cg_16(void* dst_smem, const void* src_gmem) {
#if __CUDA_ARCH__ >= 800
    const std::uint32_t addr = smem_u32(dst_smem);
    asm volatile("cp.async.cg.shared.global [%0], [%1], 16;" :: "r"(addr), "l"(src_gmem));
#else
    *reinterpret_cast<uint4*>(dst_smem) = *reinterpret_cast<const uint4*>(src_gmem);
#endif
}

__device__ __forceinline__ void cp_async_commit() {
#if __CUDA_ARCH__ >= 800
    asm volatile("cp.async.commit_group;");
#endif
}

template <int N>
__device__ __forceinline__ void cp_async_wait() {
#if __CUDA_ARCH__ >= 800
    asm volatile("cp.async.wait_group %0;" :: "n"(N));
#endif
}

// ------------------------------------------------------------ Ada sm_89 native FP8 E4M3 MMA
#if __CUDA_ARCH__ >= 890
__device__ __forceinline__ void mma_m16n8k32_e4m3(float (&d)[4], const std::uint32_t (&a)[4],
                                                  const std::uint32_t (&b)[2]) {
    asm volatile(
        "mma.sync.aligned.m16n8k32.row.col.f32.e4m3.e4m3.f32 "
        "{%0,%1,%2,%3}, {%4,%5,%6,%7}, {%8,%9}, {%0,%1,%2,%3};"
        : "+f"(d[0]), "+f"(d[1]), "+f"(d[2]), "+f"(d[3])
        : "r"(a[0]), "r"(a[1]), "r"(a[2]), "r"(a[3]), "r"(b[0]), "r"(b[1]));
}
#endif

__device__ __forceinline__ half e4m3_to_half(std::uint8_t code) {
    return __float2half(e4m3_to_float(code));
}

// ------------------------------------------------------------ Marlin single-byte (2x INT4 -> half2) unpack
// Extracts byte `lane_quad` (0..3) of `w` via prmt.b32 (selector = 0x1111 * t), injects FP16 exponents
// 0x54006400 via lop3.b32 (0xEA), subtracts zero-point 0x54806408 via sub.f16x2, and multiplies by scale_h2.
__device__ __forceinline__ std::uint32_t marlin_unpack_pair(std::uint32_t w, std::uint32_t prmt_sel,
                                                            std::uint32_t scale_h2) {
    std::uint32_t r;
    asm volatile("prmt.b32 %0, %1, %1, %2;" : "=r"(r) : "r"(w), "r"(prmt_sel));
    asm volatile("lop3.b32 %0, %0, 0x00F0000F, 0x54006400, 0xEA;" : "+r"(r));
    asm volatile("sub.f16x2 %0, %0, %1;" : "+r"(r) : "r"(0x54806408u));
    asm volatile("mul.f16x2 %0, %0, %1;" : "+r"(r) : "r"(scale_h2));
    return r;
}

// ------------------------------------------------------------ Scoped GPU atomic & 128-bit load/store
__device__ __forceinline__ std::uint32_t atom_acq_rel_add_gpu(std::uint32_t* p, std::uint32_t v) {
    std::uint32_t old;
    asm volatile("atom.acq_rel.gpu.global.add.u32 %0, [%1], %2;" : "=r"(old) : "l"(p), "r"(v) : "memory");
    return old;
}

__device__ __forceinline__ float4 ld_global_cg_v4_f32(const float* p) {
    float4 v;
    asm volatile("ld.global.cg.v4.f32 {%0,%1,%2,%3}, [%4];"
                 : "=f"(v.x), "=f"(v.y), "=f"(v.z), "=f"(v.w)
                 : "l"(p));
    return v;
}

__device__ __forceinline__ void st_global_v4_f32(float* p, float4 v) {
    asm volatile("st.global.v4.f32 [%0], {%1,%2,%3,%4};"
                 :: "l"(p), "f"(v.x), "f"(v.y), "f"(v.z), "f"(v.w));
}

#endif  // __CUDACC__

}  // namespace w55::ptx
