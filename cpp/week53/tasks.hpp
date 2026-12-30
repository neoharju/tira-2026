// Week 53: Runtime JIT Codegen, Constant-Time Assembly & Function Stitching.
// Public interfaces for all 8 tasks and their reference baselines.
#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

#include "asm_bench.hpp"

namespace w53 {

// ---------------------------------------------------------------- Task 1: Mini x86-64 Runtime JIT

// RAII wrapper owning a W^X mmap'd executable code page.
class JitScaledDot {
public:
    JitScaledDot(std::size_t k, float scale, float bias);
    ~JitScaledDot();

    JitScaledDot(const JitScaledDot&) = delete;
    JitScaledDot& operator=(const JitScaledDot&) = delete;
    JitScaledDot(JitScaledDot&& other) noexcept;
    JitScaledDot& operator=(JitScaledDot&& other) noexcept;

    [[nodiscard]] float operator()(const float* x, const float* w) const noexcept;
    [[nodiscard]] std::size_t code_bytes() const noexcept { return code_size_; }
    [[nodiscard]] std::span<const std::uint8_t> machine_code() const noexcept { return raw_code_; }

private:
    using Fn = float (*)(const float*, const float*) noexcept;
    void* mem_ = nullptr;
    std::size_t map_size_ = 0;
    std::size_t code_size_ = 0;
    Fn fn_ = nullptr;
    std::vector<std::uint8_t> raw_code_;
};

// ---------------------------------------------------------------- Task 2: Constant-time assembly

// Constant-time conditional swap of `a` and `b` (same size). Swaps iff swap_bit != 0.
void ct_cswap_u64(std::span<std::uint64_t> a, std::span<std::uint64_t> b, std::uint64_t swap_bit) noexcept;

// Constant-time 32-byte entry lookup scanning all `num_entries` rows of `table`.
void ct_lookup_32b(std::span<const std::array<std::uint8_t, 32>> table, std::size_t secret_idx,
                   std::array<std::uint8_t, 32>& out) noexcept;

// Lightweight Dudect-style Welch's t-statistic comparing two secret classes for ct_cswap_u64.
double measure_ct_cswap_welch_t(std::size_t samples);

// ---------------------------------------------------------------- Task 3: Port-disjoint function stitching

struct Aes128RoundKeys {
    alignas(16) std::array<std::uint8_t, 176> rk{};
};

Aes128RoundKeys expand_aes128_key(const std::array<std::uint8_t, 16>& key) noexcept;

struct StitchAuthTag {
    std::uint32_t crc32c = 0;
    std::uint64_t ghash_lo = 0;
    std::uint64_t ghash_hi = 0;
    friend bool operator==(const StitchAuthTag&, const StitchAuthTag&) = default;
};

// Single-pass stitched AES-128-CTR encryption + CRC32C + GF(2^128) PCLMULQDQ auth tag.
// `in` and `out` must have identical length = 16 * num_blocks.
StitchAuthTag aes_ctr_stitch_auth(std::span<const std::uint8_t> in, std::span<std::uint8_t> out,
                                  const Aes128RoundKeys& keys, std::uint64_t nonce_lo, std::uint64_t nonce_hi,
                                  const std::array<std::uint8_t, 16>& h_key) noexcept;

// ---------------------------------------------------------------- Task 4: GFNI 8x8 bit-matrix & unpacking

inline constexpr std::uint64_t kGfniIdentityMatrix = 0x0102040810204080ULL;
inline constexpr std::uint64_t kGfniBitReverseMatrix = 0x8040201008040201ULL;

// Applies an arbitrary 8x8 GF(2) affine transform to each byte (runtime-gated GFNI / AVX2 LUT fallback).
void gf2_affine_transform(std::span<const std::uint8_t> in, std::span<std::uint8_t> out, std::uint64_t matrix,
                          std::uint8_t xor_imm) noexcept;

// Transposes each 8x8 bit matrix stored in `in[i]` into `out[i]`.
void transpose_8x8_bits(std::span<const std::uint64_t> in, std::span<std::uint64_t> out) noexcept;

// Unpacks 4 signed 2-bit weights (in {-2, -1, 0, 1}) per packed byte into int8_t lanes.
void unpack_2bit_weights(std::span<const std::uint8_t> packed, std::span<std::int8_t> out) noexcept;

// ---------------------------------------------------------------- Task 5: Page-safe SIMD strlen / memchr

std::size_t pagesafe_strlen(const char* s) noexcept;
const void* pagesafe_memchr(const void* s, int c, std::size_t n) noexcept;

// ---------------------------------------------------------------- Task 6: ELF IFUNC dispatcher

// Dispatched once at dynamic-load time via STT_GNU_IFUNC to AVX-512F or AVX2 .S kernel.
float dot_ifunc(std::span<const float> a, std::span<const float> b) noexcept;
const char* active_ifunc_isa() noexcept;

// ---------------------------------------------------------------- Task 7: Overlapping small + streaming memcpy

void* fast_memcpy(void* dst, const void* src, std::size_t n) noexcept;

// ---------------------------------------------------------------- Task 8: CPU Half Capstone (JIT Quantized MLP)

class JitQuantizedMlp {
public:
    JitQuantizedMlp(std::size_t k, bool apply_relu);
    ~JitQuantizedMlp();

    JitQuantizedMlp(const JitQuantizedMlp&) = delete;
    JitQuantizedMlp& operator=(const JitQuantizedMlp&) = delete;
    JitQuantizedMlp(JitQuantizedMlp&& other) noexcept;
    JitQuantizedMlp& operator=(JitQuantizedMlp&& other) noexcept;

    // Computes Y[m, n] = act(scale[n] * sum_k X[m, k] * W_q[n, k] + bias[n]).
    // X: [M, K], W_q: [N, K] (row-major by output channel), scale: [N], bias: [N], Y: [M, N].
    void forward(std::size_t m, std::size_t n, std::span<const float> x, std::span<const std::int8_t> w_q,
                 std::span<const float> scale, std::span<const float> bias, std::span<float> y) const noexcept;

    [[nodiscard]] std::size_t code_bytes() const noexcept { return code_size_; }

private:
    using MicroFn = void (*)(const float* x, const std::int8_t* w_base, std::size_t w_stride, const float* scales,
                             const float* biases, float* out4) noexcept;
    std::size_t k_ = 0;
    bool apply_relu_ = false;
    void* mem_ = nullptr;
    std::size_t map_size_ = 0;
    std::size_t code_size_ = 0;
    MicroFn fn_ = nullptr;
};

// ---------------------------------------------------------------- Baselines (baseline.cpp)

namespace baseline {

float scaled_dot(std::span<const float> x, std::span<const float> w, float scale, float bias) noexcept;
void ct_cswap_u64(std::span<std::uint64_t> a, std::span<std::uint64_t> b, std::uint64_t swap_bit) noexcept;
void ct_lookup_32b(std::span<const std::array<std::uint8_t, 32>> table, std::size_t secret_idx,
                   std::array<std::uint8_t, 32>& out) noexcept;
StitchAuthTag aes_ctr_sequential_auth(std::span<const std::uint8_t> in, std::span<std::uint8_t> out,
                                      const Aes128RoundKeys& keys, std::uint64_t nonce_lo, std::uint64_t nonce_hi,
                                      const std::array<std::uint8_t, 16>& h_key) noexcept;
void gf2_affine_transform(std::span<const std::uint8_t> in, std::span<std::uint8_t> out, std::uint64_t matrix,
                          std::uint8_t xor_imm) noexcept;
void transpose_8x8_bits(std::span<const std::uint64_t> in, std::span<std::uint64_t> out) noexcept;
void unpack_2bit_weights(std::span<const std::uint8_t> packed, std::span<std::int8_t> out) noexcept;
std::size_t scalar_strlen(const char* s) noexcept;
const void* scalar_memchr(const void* s, int c, std::size_t n) noexcept;
float dot_branch_dispatched(std::span<const float> a, std::span<const float> b) noexcept;
void* byte_memcpy(void* dst, const void* src, std::size_t n) noexcept;
void quantized_mlp_forward(std::size_t m, std::size_t n, std::size_t k, bool apply_relu, std::span<const float> x,
                           std::span<const std::int8_t> w_q, std::span<const float> scale, std::span<const float> bias,
                           std::span<float> y) noexcept;

}  // namespace baseline

}  // namespace w53
