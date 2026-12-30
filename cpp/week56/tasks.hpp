// Week 56: Blackwell B200/B300 PTX (tcgen05, TMEM, NVFP4, TMA & PDL).
//
// Two-tier verification:
//   - Tasks 1-4 and the numerical/descriptor models for Tasks 5-8 execute natively on
//     RTX 2000/3000/4000 (sm_75, sm_86, sm_89) and pass compute-sanitizer (memcheck + racecheck).
//   - Tasks 5-8 also ship standalone Blackwell sm_100a / sm_103a PTX kernels compiled into
//     fatbins (PTX + SASS) and verified by cpp/common/check_sass.py with zero STL/LDL spills.
#pragma once
#include <cuda_fp16.h>

#include <cmath>
#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>

namespace w56 {

using cuda::std::span;

struct Shape {
    int m, n, k;
};

// Task 1: PTX mbarrier producer-consumer ring buffer (parity-bit phase tracking on sm_80+,
// disjoint-stage shared-memory fallback on sm_75). in.size() == out.size(), multiple of 128.
void ring_transform(cuda::stream_ref stream, span<const float> in, span<float> out, int stages = 4);

// Task 2: Warp-specialized producer-consumer GEMM (C = A * B, half inputs, float output).
// m, n multiples of 64; k multiple of 32.
void warp_spec_gemm(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);

// Task 3: Online NVFP4 (e2m1 + ue4m3 per 16 elements + FP32 tensor scale) and
// MXFP4 (e2m1 + ue8m0 per 32 elements) quantization + PTX lop3/prmt/dp4a block-scaled matmul.
struct Nvfp4Matrix {
    span<const std::uint8_t> packed;  // 2 e2m1 nibbles per byte (low = even col, high = odd col)
    span<const std::uint8_t> scales;  // 1 ue4m3 byte per 16 elements
    float tensor_scale;               // global FP32 tensor scale
};

struct Mxfp4Matrix {
    span<const std::uint8_t> packed;  // 2 e2m1 nibbles per byte
    span<const std::uint8_t> scales;  // 1 ue8m0 byte (2^(e - 127)) per 32 elements
};

// Host/device conversion helpers shared by tests and kernels (inline for non-RDC builds).
inline __host__ __device__ float decode_e2m1(std::uint8_t nibble) {
    static constexpr float kMag[8] = {0.0f, 0.5f, 1.0f, 1.5f, 2.0f, 3.0f, 4.0f, 6.0f};
    const float v = kMag[nibble & 0x7u];
    return (nibble & 0x8u) ? -v : v;
}

inline __host__ __device__ std::uint8_t encode_e2m1(float x) {
    const std::uint8_t sign = (x < 0.0f) ? 0x8u : 0x0u;
    const float ax = fabsf(x);
    std::uint8_t mag = 0;
    if (ax <= 0.25f) mag = 0;
    else if (ax < 0.75f) mag = 1;
    else if (ax <= 1.25f) mag = 2;
    else if (ax < 1.75f) mag = 3;
    else if (ax <= 2.5f) mag = 4;
    else if (ax < 3.5f) mag = 5;
    else if (ax <= 5.0f) mag = 6;
    else mag = 7;
    return static_cast<std::uint8_t>(sign | mag);
}

inline __host__ __device__ float decode_ue4m3(std::uint8_t code) {
    const std::uint32_t e = (code >> 3) & 0xFu;
    const std::uint32_t m = code & 0x7u;
    if (e == 0u) return static_cast<float>(m) * (1.0f / 512.0f);
    if (e == 15u && m == 7u) return 448.0f;
    const float frac = 1.0f + static_cast<float>(m) * 0.125f;
    return ldexpf(frac, static_cast<int>(e) - 7);
}

inline __host__ __device__ std::uint8_t encode_ue4m3(float x) {
    if (!(x > 0.0f)) return 0u;
    if (x >= 448.0f) return 0x7Eu;
    int exp = 0;
    const float frac = frexpf(x, &exp);
    const int e_unbiased = exp - 1;
    if (e_unbiased < -6) {
        const int m = static_cast<int>(rintf(ldexpf(x, 9)));
        if (m <= 0) return 0u;
        if (m >= 8) return 0x08u;
        return static_cast<std::uint8_t>(m);
    }
    int e_biased = e_unbiased + 7;
    const float m_scaled = (frac * 2.0f - 1.0f) * 8.0f;
    int m = static_cast<int>(rintf(m_scaled));
    if (m == 8) {
        m = 0;
        ++e_biased;
    }
    if (e_biased > 15 || (e_biased == 15 && m >= 7)) return 0x7Eu;
    return static_cast<std::uint8_t>((e_biased << 3) | (m & 7));
}

inline __host__ __device__ float decode_ue8m0(std::uint8_t code) {
    if (code == 0xFFu) return 0.0f;
    return ldexpf(1.0f, static_cast<int>(code) - 127);
}

inline __host__ __device__ std::uint8_t encode_ue8m0(float x) {
    if (!(x > 0.0f)) return 0u;
    int exp = 0;
    const float frac = frexpf(x, &exp);
    const int e_unbiased = (frac > 0.5f) ? exp : (exp - 1);
    int e_biased = e_unbiased + 127;
    if (e_biased < 0) e_biased = 0;
    if (e_biased > 254) e_biased = 254;
    return static_cast<std::uint8_t>(e_biased);
}

void quantize_nvfp4(cuda::stream_ref stream, span<const float> in, float tensor_scale,
                    span<std::uint8_t> packed, span<std::uint8_t> scales);
void quantize_mxfp4(cuda::stream_ref stream, span<const float> in,
                    span<std::uint8_t> packed, span<std::uint8_t> scales);
// C = A * B^T (A is m x k, B_t is n x k). m, n multiples of 32; k multiple of 32.
void matmul_nvfp4(cuda::stream_ref stream, Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c);
void matmul_mxfp4(cuda::stream_ref stream, Shape shape, Mxfp4Matrix a, Mxfp4Matrix b_t, span<float> c);

// Task 4: DeepGEMM-style fine-grained block-scaled INT8 GEMM with periodic FP32 promotion.
// A has 1x64 group scales [m, k/64]; B_t (n x k) has 64x64 tile scales [n/64, k/64].
// m, n, k are multiples of 64.
struct FineScaledInt8 {
    span<const std::int8_t> data;
    span<const float> scales;
};

void deepgemm_block_scaled(cuda::stream_ref stream, Shape shape, FineScaledInt8 a, FineScaledInt8 b_t,
                           span<float> c);

// Task 5: TMA 2D descriptor + bounds-clamped 128B-swizzled tile-copy software model
// (mirrors task5_b300_tma.cu compiled to sm_100a fatbin).
struct Tma2dDesc {
    int global_rows;
    int global_cols;
    int tile_rows;
    int tile_cols;
    bool swizzle_128b;
};

void tma_2d_model_copy(cuda::stream_ref stream, Tma2dDesc desc, int tile_row, int tile_col,
                       span<const float> global_src, span<float> tile_dst);

// Task 6: Blackwell UMMA descriptor & TMEM address encoder + reference TMEM GEMM model
// (mirrors task6_b300_tcgen05.cu compiled to sm_100a fatbin).
inline __host__ __device__ std::uint64_t encode_umma_smem_desc(std::uint32_t smem_addr, std::uint32_t lbo_bytes,
                                                               std::uint32_t sbo_bytes, std::uint8_t layout_type) {
    std::uint64_t desc = 0;
    desc |= static_cast<std::uint64_t>((smem_addr >> 4) & 0x3FFFu);
    desc |= static_cast<std::uint64_t>((lbo_bytes >> 4) & 0x3FFFu) << 16;
    desc |= static_cast<std::uint64_t>((sbo_bytes >> 4) & 0x3FFFu) << 32;
    desc |= static_cast<std::uint64_t>(1u) << 46;
    desc |= static_cast<std::uint64_t>(layout_type & 0x7u) << 61;
    return desc;
}

inline __host__ __device__ std::uint32_t encode_tmem_addr(std::uint16_t dp_row, std::uint16_t col) {
    return (static_cast<std::uint32_t>(dp_row & 0x7Fu) << 16) | static_cast<std::uint32_t>(col & 0x1FFu);
}

void tmem_gemm_model(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b,
                     span<float> c);

// Task 7: 2-CTA cooperative NVFP4 cluster-partitioned GEMM model
// (mirrors task7_b300_nvfp4.cu compiled to sm_103a fatbin).
void nvfp4_cta2_model(cuda::stream_ref stream, Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c);

// Task 8: Programmatic Dependent Launch (RMSNorm + scale -> GEMM) local pipeline model
// (mirrors task8_b300_pdl.cu compiled to sm_100a fatbin).
void pdl_rmsnorm_gemm_model(cuda::stream_ref stream, Shape shape, span<const float> x, span<const float> gamma,
                            span<const float> w_t, float eps, span<float> norm_scratch, span<float> out);

namespace baseline {

void ring_transform(cuda::stream_ref stream, span<const float> in, span<float> out);
void warp_spec_gemm(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);
void matmul_nvfp4(cuda::stream_ref stream, Shape shape, Nvfp4Matrix a, Nvfp4Matrix b_t, span<float> c);
void deepgemm_block_scaled(cuda::stream_ref stream, Shape shape, FineScaledInt8 a, FineScaledInt8 b_t,
                           span<float> c);

}  // namespace baseline

}  // namespace w56
