// Task 6: integers of a few bits, 8 at a time with AVX2.
//
// The bytes of 8 packed integers go to their lanes with one shuffle, each lane
// shifts by its own distance (_mm256_srlv_epi32), and an AND removes the bits of
// the neighbour. For most widths, an integer lies in 4 neighbouring bytes. For a
// few of them it needs 5: these need another way. Then the sums of the gaps. Now
// both functions are the loops of the baseline. Automatic vectorization is off for
// this file.
#include <immintrin.h>

#include <algorithm>
#include <array>
#include <cstring>

#include "tasks.hpp"

namespace w37 {

bool unpack(std::span<const std::uint8_t> packed, unsigned bits, std::uint32_t reference, std::span<std::uint32_t> out) {
    if (bits > 32 || packed.size() < (out.size() * bits + 7) / 8) return false;
    const std::uint64_t mask = (std::uint64_t{1} << bits) - 1;
    for (std::size_t i = 0; i < out.size(); ++i) {
        const std::size_t bit = i * bits, left = packed.size() - bit / 8;
        std::uint64_t word = 0;  // the 8 bytes from the first bit on, or as many as there are
        if (left > 0) std::memcpy(&word, &packed[bit / 8], std::min<std::size_t>(left, 8));  // 0 only if bits is 0
        out[i] = reference + static_cast<std::uint32_t>(word >> (bit % 8) & mask);
    }
    return true;
}

void prefix_sum(std::span<std::uint32_t> values, std::uint32_t start) {
    for (std::uint32_t& v : values) v = start += v;
}

}  // namespace w37
