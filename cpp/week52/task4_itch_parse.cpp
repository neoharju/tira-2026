// Task 4: Zero-copy SBE/ITCH binary + ASCII price/qty parser using AVX2
// (vpmaddubsw / vpmaddwd) + BMI2 (pext).
#include "tasks.hpp"

#include <immintrin.h>

#include <algorithm>
#include <bit>
#include <cstring>

namespace w52 {

namespace {

inline std::uint64_t read_be64_fast(const std::uint8_t* p) noexcept {
    std::uint64_t v = 0;
    std::memcpy(&v, p, sizeof(v));
    return std::byteswap(v);
}

// Parses four 8-digit ASCII fields packed in 32 bytes (two 16-byte price+qty slices)
// into 4 uint32 values and returns a 4-bit validity mask (bit k = 1 iff 8-byte lane k is all '0'..'9').
inline std::uint32_t parse_four_ascii8_avx2(const std::uint8_t* slice0, const std::uint8_t* slice1,
                                            std::uint32_t out_vals[4]) noexcept {
    const __m128i lo128 = _mm_loadu_si128(reinterpret_cast<const __m128i*>(slice0));
    const __m128i hi128 = _mm_loadu_si128(reinterpret_cast<const __m128i*>(slice1));
    const __m256i chars = _mm256_inserti128_si256(_mm256_castsi128_si256(lo128), hi128, 1);

    // Unsigned range check: byte in ['0', '9'] <=> (byte - '0') <= 9 <=> (byte - '0' - 128) <= (9 - 128) signed.
    const __m256i ascii0 = _mm256_set1_epi8('0');
    const __m256i digits = _mm256_sub_epi8(chars, ascii0);
    const __m256i bias = _mm256_set1_epi8(static_cast<char>(-128));
    const __m256i biased = _mm256_add_epi8(digits, bias);
    const __m256i max_valid = _mm256_set1_epi8(static_cast<char>(-128 + 9));
    // Non-zero byte wherever digit is invalid (> 9 unsigned).
    const __m256i bad_mask = _mm256_cmpgt_epi8(biased, max_valid);
    const std::uint32_t bad_bits = static_cast<std::uint32_t>(_mm256_movemask_epi8(bad_mask));

    // Multiply adjacent digit pairs by [10, 1] -> 16-bit values in [0..99]
    const __m256i mul_10_1 = _mm256_set1_epi16(0x010A);  // low byte 10, high byte 1
    const __m256i pairs = _mm256_maddubs_epi16(digits, mul_10_1);

    // Multiply adjacent 16-bit pairs by [100, 1] -> 32-bit values in [0..9999]
    const __m256i mul_100_1 = _mm256_set1_epi32(0x00010064);  // low word 100, high word 1
    const __m256i quads = _mm256_madd_epi16(pairs, mul_100_1);

    // Combine pairs of 32-bit quads: hi * 10000 + lo.
    // quads holds [hi0, lo0, hi1, lo1 | hi2, lo2, hi3, lo3] in 32-bit lanes.
    alignas(32) std::uint32_t q[8];
    _mm256_store_si256(reinterpret_cast<__m256i*>(q), quads);
    out_vals[0] = q[0] * 10000u + q[1];
    out_vals[1] = q[2] * 10000u + q[3];
    out_vals[2] = q[4] * 10000u + q[5];
    out_vals[3] = q[6] * 10000u + q[7];

    // Check 8-byte blocks for zero bad bits
    const std::uint32_t v0 = (bad_bits & 0x0000'00FFu) == 0u ? 1u : 0u;
    const std::uint32_t v1 = (bad_bits & 0x0000'FF00u) == 0u ? 2u : 0u;
    const std::uint32_t v2 = (bad_bits & 0x00FF'0000u) == 0u ? 4u : 0u;
    const std::uint32_t v3 = (bad_bits & 0xFF00'0000u) == 0u ? 8u : 0u;
    return v0 | v1 | v2 | v3;
}

inline void decode_header_bmi2(const std::uint8_t* raw, ParsedItch& dst) noexcept {
    const std::uint64_t hdr = read_be64_fast(raw);
    const std::uint64_t ref = read_be64_fast(raw + 8);
    const std::uint8_t sf = static_cast<std::uint8_t>((hdr >> 48) & 0xFFu);
    dst.timestamp_ns = hdr & 0x0000'FFFF'FFFF'FFFFULL;
    dst.msg_type = static_cast<std::uint8_t>(hdr >> 56);
    dst.side = static_cast<std::uint8_t>(sf >> 7);
    dst.flags = static_cast<std::uint8_t>(sf & 0x7Fu);
    dst.venue_id = static_cast<std::uint32_t>(_pext_u64(ref, kVenuePextMask));
    dst.seq_num = _pext_u64(ref, kSeqPextMask);
}

}  // namespace

std::size_t parse_itch_batch(std::span<const ItchFrame> frames, std::span<ParsedItch> out) {
    const std::size_t n = std::min(frames.size(), out.size());
    std::size_t valid_count = 0;
    std::size_t i = 0;

    for (; i + 1 < n; i += 2) {
        const auto* r0 = frames[i].raw.data();
        const auto* r1 = frames[i + 1].raw.data();

        std::uint32_t vals[4];
        const std::uint32_t mask = parse_four_ascii8_avx2(r0 + 16, r1 + 16, vals);

        ParsedItch p0{};
        decode_header_bmi2(r0, p0);
        const bool ok0 = (mask & 0x3u) == 0x3u;
        p0.price = ok0 ? vals[0] : 0u;
        p0.qty = ok0 ? vals[1] : 0u;
        p0.valid = ok0 ? 1u : 0u;
        out[i] = p0;

        ParsedItch p1{};
        decode_header_bmi2(r1, p1);
        const bool ok1 = (mask & 0xCu) == 0xCu;
        p1.price = ok1 ? vals[2] : 0u;
        p1.qty = ok1 ? vals[3] : 0u;
        p1.valid = ok1 ? 1u : 0u;
        out[i + 1] = p1;

        valid_count += static_cast<std::size_t>(p0.valid) + static_cast<std::size_t>(p1.valid);
    }

    if (i < n) {
        const auto* r0 = frames[i].raw.data();
        std::uint32_t vals[4];
        const std::uint32_t mask = parse_four_ascii8_avx2(r0 + 16, r0 + 16, vals);
        ParsedItch p0{};
        decode_header_bmi2(r0, p0);
        const bool ok0 = (mask & 0x3u) == 0x3u;
        p0.price = ok0 ? vals[0] : 0u;
        p0.qty = ok0 ? vals[1] : 0u;
        p0.valid = ok0 ? 1u : 0u;
        out[i] = p0;
        valid_count += p0.valid;
    }

    return valid_count;
}

}  // namespace w52
