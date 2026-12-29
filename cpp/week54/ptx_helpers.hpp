// Inline PTX primitives for Week 54 (compatible with sm_75, sm_86, and sm_89).
#pragma once
#include <cuda_fp16.h>

#include <cstdint>

namespace w54::ptx {

// ------------------------------------------------------------ Cache-policy loads/stores
__device__ __forceinline__ float ld_global_ca_f32(const float* p) {
    float v;
    asm volatile("ld.global.ca.f32 %0, [%1];" : "=f"(v) : "l"(p));
    return v;
}

__device__ __forceinline__ float ld_global_cg(const float* p) {
    float v;
#if __CUDA_ARCH__ >= 800
    asm volatile("ld.global.cg.L2::256B.f32 %0, [%1];" : "=f"(v) : "l"(p));
#else
    asm volatile("ld.global.cg.f32 %0, [%1];" : "=f"(v) : "l"(p));
#endif
    return v;
}

__device__ __forceinline__ int ld_global_cg_i32(const int* p) {
    int v;
#if __CUDA_ARCH__ >= 800
    asm volatile("ld.global.cg.L2::256B.s32 %0, [%1];" : "=r"(v) : "l"(p));
#else
    asm volatile("ld.global.cg.s32 %0, [%1];" : "=r"(v) : "l"(p));
#endif
    return v;
}

__device__ __forceinline__ std::uint32_t ld_global_cg_u32(const std::uint32_t* p) {
    std::uint32_t v;
    asm volatile("ld.global.cg.u32 %0, [%1];" : "=r"(v) : "l"(p));
    return v;
}

__device__ __forceinline__ int ld_global_cs_i32(const int* p) {
    int v;
#if __CUDA_ARCH__ >= 800
    asm volatile("ld.global.L2::256B.cs.s32 %0, [%1];" : "=r"(v) : "l"(p));
#else
    asm volatile("ld.global.cs.s32 %0, [%1];" : "=r"(v) : "l"(p));
#endif
    return v;
}

__device__ __forceinline__ float ld_global_cs_f32(const float* p) {
    float v;
#if __CUDA_ARCH__ >= 800
    asm volatile("ld.global.L2::256B.cs.f32 %0, [%1];" : "=f"(v) : "l"(p));
#else
    asm volatile("ld.global.cs.f32 %0, [%1];" : "=f"(v) : "l"(p));
#endif
    return v;
}

__device__ __forceinline__ void st_global_cs_f32(float* p, float v) {
    asm volatile("st.global.cs.f32 [%0], %1;" :: "l"(p), "f"(v));
}

__device__ __forceinline__ uint4 ld_global_nc_v4(const void* p) {
    uint4 v;
    asm volatile("ld.global.nc.v4.u32 {%0,%1,%2,%3}, [%4];"
                 : "=r"(v.x), "=r"(v.y), "=r"(v.z), "=r"(v.w)
                 : "l"(p));
    return v;
}

__device__ __forceinline__ void st_global_cs_v4(void* p, uint4 v) {
    asm volatile("st.global.cs.v4.u32 [%0], {%1,%2,%3,%4};"
                 :: "l"(p), "r"(v.x), "r"(v.y), "r"(v.z), "r"(v.w));
}

__device__ __forceinline__ void st_global_wb_v4(void* p, uint4 v) {
    asm volatile("st.global.wb.v4.u32 [%0], {%1,%2,%3,%4};"
                 :: "l"(p), "r"(v.x), "r"(v.y), "r"(v.z), "r"(v.w));
}

// ------------------------------------------------------------ Marlin INT4 -> FP16 unpack
// Unpacks 8 unsigned 4-bit weights q0..q7 (low nibble first) from one uint32_t into 4 half2 words
// with symmetric zero-point 8 and group scale: out_k = half(q_k - 8) * scale.
// Zero I2F instructions: uses prmt.b32 + lop3.b32 (0xEA) + sub.f16x2 + mul.f16x2.
//
// IEEE-754 FP16 exponent alchemy:
//   - Low halfword:  0x6400 | q_even      == 2^10 * (1 + q_even / 1024) == 1024 + q_even
//   - High halfword: 0x5400 | (q_odd << 4)== 2^6  * (1 + 16*q_odd/1024) == 64 + q_odd
//   Subtracting {72.0h, 1032.0h} == 0x54806408 yields exact integers {q_odd - 8, q_even - 8}.
__device__ __forceinline__ void marlin_unpack_u4x8(std::uint32_t w, std::uint32_t scale_h2,
                                                   std::uint32_t (&out)[4]) {
    constexpr std::uint32_t mask = 0x00F0000Fu;
    constexpr std::uint32_t exp_bias = 0x54006400u;
    constexpr std::uint32_t zero_sub = 0x54806408u;

    std::uint32_t t0, t1, t2, t3;
    asm volatile("prmt.b32 %0, %1, %1, 0x0000;" : "=r"(t0) : "r"(w));
    asm volatile("prmt.b32 %0, %1, %1, 0x1111;" : "=r"(t1) : "r"(w));
    asm volatile("prmt.b32 %0, %1, %1, 0x2222;" : "=r"(t2) : "r"(w));
    asm volatile("prmt.b32 %0, %1, %1, 0x3333;" : "=r"(t3) : "r"(w));

    asm volatile("lop3.b32 %0, %1, %2, %3, 0xEA;" : "=r"(out[0]) : "r"(t0), "r"(mask), "r"(exp_bias));
    asm volatile("lop3.b32 %0, %1, %2, %3, 0xEA;" : "=r"(out[1]) : "r"(t1), "r"(mask), "r"(exp_bias));
    asm volatile("lop3.b32 %0, %1, %2, %3, 0xEA;" : "=r"(out[2]) : "r"(t2), "r"(mask), "r"(exp_bias));
    asm volatile("lop3.b32 %0, %1, %2, %3, 0xEA;" : "=r"(out[3]) : "r"(t3), "r"(mask), "r"(exp_bias));

    asm volatile("sub.f16x2 %0, %0, %1;" : "+r"(out[0]) : "r"(zero_sub));
    asm volatile("sub.f16x2 %0, %0, %1;" : "+r"(out[1]) : "r"(zero_sub));
    asm volatile("sub.f16x2 %0, %0, %1;" : "+r"(out[2]) : "r"(zero_sub));
    asm volatile("sub.f16x2 %0, %0, %1;" : "+r"(out[3]) : "r"(zero_sub));

    asm volatile("mul.f16x2 %0, %0, %1;" : "+r"(out[0]) : "r"(scale_h2));
    asm volatile("mul.f16x2 %0, %0, %1;" : "+r"(out[1]) : "r"(scale_h2));
    asm volatile("mul.f16x2 %0, %0, %1;" : "+r"(out[2]) : "r"(scale_h2));
    asm volatile("mul.f16x2 %0, %0, %1;" : "+r"(out[3]) : "r"(scale_h2));
}

// ------------------------------------------------------------ FlashAttention-4 FMA poly exp2
// Degree-3 Remez relative-error minimax polynomial for 2^f on [-0.5, 0.5]:
//   max relative error = 7.48e-5 (< 0.08 FP16 ULPs), zero SFU (MUFU) instructions.
__device__ __forceinline__ float exp2_poly_fma(float x) {
    constexpr float magic = 12582912.0f;  // 1.5 * 2^23 == 0x4b400000
    constexpr float c0 = 9.999280735e-01f;
    constexpr float c1 = 6.932609855e-01f;
    constexpr float c2 = 2.426111222e-01f;
    constexpr float c3 = 5.517166907e-02f;

    float xc;
    asm volatile(
        "max.f32 %0, %1, -126.0;\n\t"
        "min.f32 %0, %0, 127.499;"
        : "=f"(xc)
        : "f"(x));

    float z, nf, f;
    asm volatile("add.rn.f32 %0, %1, %2;" : "=f"(z) : "f"(xc), "f"(magic));
    asm volatile("sub.rn.f32 %0, %1, %2;" : "=f"(nf) : "f"(z), "f"(magic));
    asm volatile("sub.rn.f32 %0, %1, %2;" : "=f"(f) : "f"(xc), "f"(nf));

    float p;
    asm volatile("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(c3), "f"(f), "f"(c2));
    asm volatile("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c1));
    asm volatile("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c0));

    // Low 9 bits of float_as_int(z) + 127 equal (round(xc) + 127); shifting left by 23 yields 2^n.
    std::uint32_t zb = __float_as_uint(z);
    std::uint32_t scale_bits;
    asm volatile(
        "add.u32 %0, %1, 127;\n\t"
        "shl.b32 %0, %0, 23;"
        : "=r"(scale_bits)
        : "r"(zb));
    float two_n = __uint_as_float(scale_bits);

    float out;
    asm volatile("mul.rn.f32 %0, %1, %2;" : "=f"(out) : "f"(p), "f"(two_n));
    return (x < -126.0f) ? 0.0f : out;
}

// Streamlined FlashAttention softmax-domain (x <= 0) degree-3 minimax polynomial exp2:
// clamps at -126.0f (where 2^-126 ~ 1.17e-38 vanishes in softmax sums) with no branch/select.
// Non-volatile asm lets ptxas freely interleave FMA/INT instructions with SFU MUFU.EX2 ops!
__device__ __forceinline__ float exp2_poly_softmax_fma(float x) {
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
    asm("add.u32 %0, %1, 127;\n\tshl.b32 %0, %0, 23;"
        : "=r"(scale_bits)
        : "r"(__float_as_uint(z)));
    asm("mul.rn.f32 %0, %1, %2;" : "=f"(out) : "f"(p), "f"(__uint_as_float(scale_bits)));
    return out;
}

// Fused accumulate variant (acc += 2^x) for inputs pre-clamped to [-126, 126]:
// Saves 2 FP32 instructions per call (eliminates FMNMX clamp and fuses FMUL + FADD into 1 FFMA),
// matching Turing/Ampere's exact 4:1 FP32:SFU balance when paired with 4 SFU ex2 ops.
__device__ __forceinline__ float exp2_poly_fma_acc(float x, float acc) {
    constexpr float magic = 12582912.0f;
    constexpr float c0 = 9.999280735e-01f;
    constexpr float c1 = 6.932609855e-01f;
    constexpr float c2 = 2.426111222e-01f;
    constexpr float c3 = 5.517166907e-02f;

    float z, nf, f, p, out;
    asm("add.rn.f32 %0, %1, %2;" : "=f"(z) : "f"(x), "f"(magic));
    asm("sub.rn.f32 %0, %1, %2;" : "=f"(nf) : "f"(z), "f"(magic));
    asm("sub.rn.f32 %0, %1, %2;" : "=f"(f) : "f"(x), "f"(nf));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(p) : "f"(c3), "f"(f), "f"(c2));
    asm("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c1));
    asm("fma.rn.f32 %0, %0, %1, %2;" : "+f"(p) : "f"(f), "f"(c0));

    std::uint32_t scale_bits;
    asm("add.u32 %0, %1, 127;\n\tshl.b32 %0, %0, 23;"
        : "=r"(scale_bits)
        : "r"(__float_as_uint(z)));
    asm("fma.rn.f32 %0, %1, %2, %3;" : "=f"(out) : "f"(p), "f"(__uint_as_float(scale_bits)), "f"(acc));
    return out;
}

__device__ __forceinline__ float exp2_sfu(float x) {
    float out;
    asm("ex2.approx.ftz.f32 %0, %1;" : "=f"(out) : "f"(x));
    return out;
}

// ------------------------------------------------------------ Warp reductions & match
__device__ __forceinline__ int redux_add_s32(int v) {
#if __CUDA_ARCH__ >= 800
    int out;
    asm volatile("redux.sync.add.s32 %0, %1, 0xffffffff;" : "=r"(out) : "r"(v));
    return out;
#else
#pragma unroll
    for (int offset = 16; offset > 0; offset >>= 1) {
        int other;
        asm volatile("shfl.sync.bfly.b32 %0, %1, %2, 0x1f, 0xffffffff;"
                     : "=r"(other) : "r"(v), "r"(offset));
        v += other;
    }
    return v;
#endif
}

__device__ __forceinline__ int redux_max_s32(int v) {
#if __CUDA_ARCH__ >= 800
    int out;
    asm volatile("redux.sync.max.s32 %0, %1, 0xffffffff;" : "=r"(out) : "r"(v));
    return out;
#else
#pragma unroll
    for (int offset = 16; offset > 0; offset >>= 1) {
        int other;
        asm volatile("shfl.sync.bfly.b32 %0, %1, %2, 0x1f, 0xffffffff;"
                     : "=r"(other) : "r"(v), "r"(offset));
        v = (other > v) ? other : v;
    }
    return v;
#endif
}

__device__ __forceinline__ std::uint32_t match_any_u32(std::uint32_t mask, std::uint32_t val) {
    std::uint32_t peer_mask;
    asm volatile("match.any.sync.b32 %0, %1, %2;" : "=r"(peer_mask) : "r"(val), "r"(mask));
    return peer_mask;
}

// ------------------------------------------------------------ Scoped GPU memory & nanosleep
__device__ __forceinline__ std::uint32_t ld_relaxed_gpu_u32(const std::uint32_t* p) {
    std::uint32_t v;
    asm volatile("ld.relaxed.gpu.global.u32 %0, [%1];" : "=r"(v) : "l"(p) : "memory");
    return v;
}

__device__ __forceinline__ std::uint32_t ld_acquire_gpu_u32(const std::uint32_t* p) {
    std::uint32_t v;
    asm volatile("ld.acquire.gpu.global.u32 %0, [%1];" : "=r"(v) : "l"(p) : "memory");
    return v;
}

__device__ __forceinline__ void st_release_gpu_u32(std::uint32_t* p, std::uint32_t v) {
    asm volatile("st.release.gpu.global.u32 [%0], %1;" :: "l"(p), "r"(v) : "memory");
}

__device__ __forceinline__ std::uint32_t atom_relaxed_add_gpu_u32(std::uint32_t* p, std::uint32_t v) {
    std::uint32_t old;
    asm volatile("atom.relaxed.gpu.global.add.u32 %0, [%1], %2;" : "=r"(old) : "l"(p), "r"(v) : "memory");
    return old;
}

__device__ __forceinline__ std::uint32_t atom_acq_rel_add_gpu_u32(std::uint32_t* p, std::uint32_t v) {
    std::uint32_t old;
    asm volatile("atom.acq_rel.gpu.global.add.u32 %0, [%1], %2;" : "=r"(old) : "l"(p), "r"(v) : "memory");
    return old;
}

__device__ __forceinline__ void nanosleep_u32(std::uint32_t ns) {
    asm volatile("nanosleep.u32 %0;" :: "r"(ns));
}

}  // namespace w54::ptx
