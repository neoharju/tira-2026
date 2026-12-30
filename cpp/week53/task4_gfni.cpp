// Task 4: GFNI (vgf2p8affineqb) 8x8 bit-matrix affine transform, 8x8 bit-matrix transpose,
// and 2-bit weight unpacking, runtime-guarded via has_gfni() with a fast AVX2 vpshufb fallback.
#include "tasks.hpp"

#include <immintrin.h>

#include <algorithm>
#include <array>
#include <bit>
#include <cstring>

extern "C" {
void w53_gfni_affine_asm(const std::uint8_t* in, std::uint8_t* out, std::size_t n, std::uint64_t matrix,
                         std::uint8_t xor_imm) noexcept;
}

namespace w53 {

namespace {

inline std::uint8_t gf2_affine_byte(std::uint8_t x, std::uint64_t matrix, std::uint8_t xor_imm) noexcept {
    std::uint8_t res = 0;
    for (int b = 0; b < 8; ++b) {
        const auto row = static_cast<std::uint8_t>((matrix >> ((7 - b) * 8)) & 0xFFu);
        const auto bit = static_cast<std::uint8_t>(std::popcount(static_cast<unsigned>(x & row)) & 1);
        res |= static_cast<std::uint8_t>(bit << b);
    }
    return static_cast<std::uint8_t>(res ^ xor_imm);
}

// Fast AVX2 fallback: split any 8x8 GF(2) linear map M*x into two 4-bit->8-bit vpshufb tables:
//   M * x ^ c = T_lo[x & 0xF] ^ T_hi[x >> 4] ^ c.
void avx2_gf2_affine(const std::uint8_t* in, std::uint8_t* out, std::size_t n, std::uint64_t matrix,
                     std::uint8_t xor_imm) noexcept {
    alignas(16) std::array<std::uint8_t, 16> lo_lut{};
    alignas(16) std::array<std::uint8_t, 16> hi_lut{};
    for (std::uint8_t v = 0; v < 16; ++v) {
        lo_lut[v] = gf2_affine_byte(v, matrix, xor_imm);
        hi_lut[v] = gf2_affine_byte(static_cast<std::uint8_t>(v << 4), matrix, 0);
    }
    const __m128i lo128 = _mm_load_si128(reinterpret_cast<const __m128i*>(lo_lut.data()));
    const __m128i hi128 = _mm_load_si128(reinterpret_cast<const __m128i*>(hi_lut.data()));
    const __m256i v_lo = _mm256_broadcastsi128_si256(lo128);
    const __m256i v_hi = _mm256_broadcastsi128_si256(hi128);
    const __m256i mask0f = _mm256_set1_epi8(0x0F);

    std::size_t i = 0;
    for (; i + 32 <= n; i += 32) {
        const __m256i x = _mm256_loadu_si256(reinterpret_cast<const __m256i*>(in + i));
        const __m256i lo = _mm256_and_si256(x, mask0f);
        const __m256i hi = _mm256_and_si256(_mm256_srli_epi16(x, 4), mask0f);
        const __m256i y = _mm256_xor_si256(_mm256_shuffle_epi8(v_lo, lo), _mm256_shuffle_epi8(v_hi, hi));
        _mm256_storeu_si256(reinterpret_cast<__m256i*>(out + i), y);
    }
    for (; i < n; ++i) {
        out[i] = static_cast<std::uint8_t>(lo_lut[in[i] & 0x0Fu] ^ hi_lut[in[i] >> 4]);
    }
}

}  // namespace

void gf2_affine_transform(std::span<const std::uint8_t> in, std::span<std::uint8_t> out, std::uint64_t matrix,
                          std::uint8_t xor_imm) noexcept {
    const std::size_t n = std::min(in.size(), out.size());
    if (n == 0) return;
    if (tira::asm_util::has_gfni()) {
        w53_gfni_affine_asm(in.data(), out.data(), n, matrix, xor_imm);
        return;
    }
    avx2_gf2_affine(in.data(), out.data(), n, matrix, xor_imm);
}

void transpose_8x8_bits(std::span<const std::uint64_t> in, std::span<std::uint64_t> out) noexcept {
    const std::size_t n = std::min(in.size(), out.size());
    std::size_t i = 0;

    // AVX2 4-at-a-time 8x8 bit-matrix transpose using vpmovmskb + vpaddb:
    // Each vpmovmskb extracts bit 7 of all 32 bytes (= 1 column across 4 matrices simultaneously).
    for (; i + 4 <= n; i += 4) {
        __m256i v = _mm256_loadu_si256(reinterpret_cast<const __m256i*>(in.data() + i));
        std::uint64_t m0 = 0, m1 = 0, m2 = 0, m3 = 0;
        for (int col = 7; col >= 0; --col) {
            const auto bits = static_cast<std::uint32_t>(_mm256_movemask_epi8(v));
            const int shift = col * 8;
            m0 |= static_cast<std::uint64_t>((bits >> 0) & 0xFFu) << shift;
            m1 |= static_cast<std::uint64_t>((bits >> 8) & 0xFFu) << shift;
            m2 |= static_cast<std::uint64_t>((bits >> 16) & 0xFFu) << shift;
            m3 |= static_cast<std::uint64_t>((bits >> 24) & 0xFFu) << shift;
            v = _mm256_add_epi8(v, v);  // shift every byte left by 1 bit
        }
        out[i + 0] = m0;
        out[i + 1] = m1;
        out[i + 2] = m2;
        out[i + 3] = m3;
    }

    for (; i < n; ++i) {
        std::uint64_t x = in[i];
        // Delta-swap 8x8 bit transpose
        std::uint64_t t = (x ^ (x >> 7)) & 0x00AA00AA00AA00AAULL;
        x = x ^ t ^ (t << 7);
        t = (x ^ (x >> 14)) & 0x0000CCCC0000CCCCULL;
        x = x ^ t ^ (t << 14);
        t = (x ^ (x >> 28)) & 0x00000000F0F0F0F0ULL;
        x = x ^ t ^ (t << 28);
        out[i] = x;
    }
}

void unpack_2bit_weights(std::span<const std::uint8_t> packed, std::span<std::int8_t> out) noexcept {
    const std::size_t n = std::min(packed.size(), out.size() / 4u);
    if (n == 0) return;

    // Maps each 2-bit code {0,1,2,3} -> signed {-2,-1,0,1} via byte broadcast + shift + mask + sub.
    // Processes 8 packed bytes -> 32 unpacked int8_t weights per AVX2 iteration!
    const __m256i dup_shuf = _mm256_setr_epi8(
        0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3,
        4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7);
    // Multiply-shift trick on 16-bit lanes or direct bit-isolate + vpshufb:
    // Lane k%4 needs bits (2*(k%4))..(+1) moved to [1:0].
    // Using 16-bit shift on pairs: lane 0 -> >>0, lane 1 -> >>2, lane 2 -> >>4, lane 3 -> >>6.
    // Multiply each replicated byte by {64, 16, 4, 1} using 16-bit pmullw or 4-entry mask?
    // Even simpler: isolate 2-bit groups with masks {0x03, 0x0C, 0x30, 0xC0} and multiply?
    // Cleanest zero-mul AVX2: separate even/odd pairs with vpshufb!
    const __m256i lut_c0 = _mm256_setr_epi8(-2, -1, 0, 1, -2, -1, 0, 1, -2, -1, 0, 1, -2, -1, 0, 1,
                                            -2, -1, 0, 1, -2, -1, 0, 1, -2, -1, 0, 1, -2, -1, 0, 1);
    const __m256i lut_c1 = _mm256_setr_epi8(-2, -2, -2, -2, -1, -1, -1, -1, 0, 0, 0, 0, 1, 1, 1, 1,
                                            -2, -2, -2, -2, -1, -1, -1, -1, 0, 0, 0, 0, 1, 1, 1, 1);
    const __m256i mask0f = _mm256_set1_epi8(0x0F);
    const __m256i blend_hi = _mm256_setr_epi8(0, 0, -1, -1, 0, 0, -1, -1, 0, 0, -1, -1, 0, 0, -1, -1,
                                              0, 0, -1, -1, 0, 0, -1, -1, 0, 0, -1, -1, 0, 0, -1, -1);
    const __m256i blend_odd = _mm256_setr_epi8(0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1,
                                               0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1, 0, -1);

    std::size_t i = 0;
    for (; i + 8 <= n; i += 8) {
        std::uint64_t chunk = 0;
        std::memcpy(&chunk, packed.data() + i, 8);
        const __m128i lo128 = _mm_cvtsi64_si128(static_cast<long long>(chunk));
        const __m256i bcast = _mm256_broadcastsi128_si256(lo128);
        const __m256i dup = _mm256_shuffle_epi8(bcast, dup_shuf);
        // Low nibble for positions 0,1; high nibble shifted right by 4 for positions 2,3
        const __m256i lo_nib = _mm256_and_si256(dup, mask0f);
        const __m256i hi_nib = _mm256_and_si256(_mm256_srli_epi16(dup, 4), mask0f);
        const __m256i nib = _mm256_blendv_epi8(lo_nib, hi_nib, blend_hi);
        // Even positions (0,2) use bits [1:0] via lut_c0; odd positions (1,3) use bits [3:2] via lut_c1
        const __m256i w_even = _mm256_shuffle_epi8(lut_c0, nib);
        const __m256i w_odd = _mm256_shuffle_epi8(lut_c1, nib);
        const __m256i unpacked = _mm256_blendv_epi8(w_even, w_odd, blend_odd);
        _mm256_storeu_si256(reinterpret_cast<__m256i*>(out.data() + i * 4u), unpacked);
    }

    for (; i < n; ++i) {
        const std::uint8_t b = packed[i];
        out[i * 4u + 0u] = static_cast<std::int8_t>(static_cast<int>((b >> 0) & 3u) - 2);
        out[i * 4u + 1u] = static_cast<std::int8_t>(static_cast<int>((b >> 2) & 3u) - 2);
        out[i * 4u + 2u] = static_cast<std::int8_t>(static_cast<int>((b >> 4) & 3u) - 2);
        out[i * 4u + 3u] = static_cast<std::int8_t>(static_cast<int>((b >> 6) & 3u) - 2);
    }
}

}  // namespace w53
