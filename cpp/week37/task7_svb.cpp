// Task 7: Stream VByte, 4 integers for each control byte.
//
// A control byte has 256 possible values, so everything about it can be in a
// table: how to move the data bytes to 4 lanes (for _mm_shuffle_epi8), and how many
// data bytes the 4 integers use. A load of 16 bytes must not go over the end of the
// input. Now this is the loop of the baseline: one integer at a time, without a
// branch for its length. Automatic vectorization is off for this file.
#include <immintrin.h>

#include <cstring>

#include "tasks.hpp"

namespace w37 {

std::optional<std::size_t> svb_decode(std::span<const std::uint8_t> in, std::span<std::uint32_t> out) {
    const std::size_t control_bytes = (out.size() + 3) / 4;
    if (in.size() < control_bytes) return std::nullopt;
    std::size_t at = control_bytes;
    for (std::size_t i = 0; i < out.size(); ++i) {
        const std::size_t length = (in[i / 4] >> (2 * (i % 4)) & 3) + 1u, left = in.size() - at;
        if (left < length) return std::nullopt;
        std::uint32_t word = 0;  // the next 4 bytes, or as many as there are
        if (left >= 4) std::memcpy(&word, &in[at], 4);
        else std::memcpy(&word, &in[at], left);
        out[i] = word & (0xFFFF'FFFF >> (32 - 8 * length));  // without the bytes of the next integer
        at += length;
    }
    return at;
}

}  // namespace w37
