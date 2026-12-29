// Week 37: 64 bytes of text at a time. This file is given (you do not need to
// change it). Tasks 1, 2 and 3 are built from these pieces.
//
// A block is 64 bytes, because a machine word has 64 bits: a question about each
// byte ("are you a comma?") has an answer that fits in one std::uint64_t. Bit i
// of the answer belongs to byte i.
#pragma once
#include <immintrin.h>

#include <array>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <string_view>

namespace w37 {

struct Block {
    __m256i low, high;  // bytes 0 ... 31 and bytes 32 ... 63

    // Reads the 64 bytes p[0] ... p[63].
    [[nodiscard]] static Block load(const char* p) {
        return {_mm256_loadu_si256(reinterpret_cast<const __m256i*>(p)), _mm256_loadu_si256(reinterpret_cast<const __m256i*>(p + 32))};
    }

    // The end of a text: rest.size() < 64. It reads no byte after the end of
    // `rest`. The other bytes of the block are 0.
    [[nodiscard]] static Block load_rest(std::string_view rest) {
        alignas(32) std::array<char, 64> copy{};
        if (!rest.empty()) std::memcpy(copy.data(), rest.data(), rest.size());
        return load(copy.data());
    }

    // Bit i of the result is 1 if byte i is the character c.
    [[nodiscard]] std::uint64_t equal(char c) const {
        const __m256i all = _mm256_set1_epi8(c);
        return mask(_mm256_cmpeq_epi8(low, all), _mm256_cmpeq_epi8(high, all));
    }

    // One bit for each byte of the two registers: the highest bit of the byte.
    [[nodiscard]] static std::uint64_t mask(__m256i lo, __m256i hi) {
        const auto a = static_cast<std::uint32_t>(_mm256_movemask_epi8(lo));
        const auto b = static_cast<std::uint32_t>(_mm256_movemask_epi8(hi));
        return std::uint64_t{b} << 32 | a;
    }
};

// Bit i of the result is the XOR of the bits 0 ... i of x: it is 1 if there is
// an odd number of 1 bits up to there. A multiplication without carries by a
// number whose bits are all 1 computes the 64 bits at the same time.
[[nodiscard]] inline std::uint64_t prefix_xor(std::uint64_t x) {
    const __m128i ones = _mm_set1_epi8(static_cast<char>(0xFF));
    const __m128i product = _mm_clmulepi64_si128(_mm_set_epi64x(0, static_cast<long long>(x)), ones, 0);
    return static_cast<std::uint64_t>(_mm_cvtsi128_si64(product));
}

// 64 copies of the highest bit of x: all bits 1 if it is 1, and 0 if not. This
// takes the state at the end of a block to the next block.
[[nodiscard]] inline std::uint64_t spread_last(std::uint64_t x) { return static_cast<std::uint64_t>(static_cast<std::int64_t>(x) >> 63); }

}  // namespace w37
