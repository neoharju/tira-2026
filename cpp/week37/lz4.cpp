#include "lz4.hpp"

#include <immintrin.h>

#include <algorithm>
#include <array>
#include <cstring>
#include <stdexcept>

namespace w37 {

namespace {

// Reads the rest of a length. The 4 bits of the token hold 0 to 15, and 15 means:
// add the next byte, and go on while this byte is 255. Rejects any length above
// `limit` without overflowing size_t.
bool read_length(std::span<const std::uint8_t> in, std::size_t& i, std::size_t& length, std::size_t limit) {
    if (length > limit) return false;
    if (length < 15) return true;
    std::uint8_t more = 255;
    while (more == 255) {
        if (i == in.size()) return false;
        more = in[i++];
        if (more > limit - length) return false;
        length += more;
    }
    return true;
}

void copy16(std::uint8_t* to, const std::uint8_t* from) {
    _mm_storeu_si128(reinterpret_cast<__m128i*>(to), _mm_loadu_si128(reinterpret_cast<const __m128i*>(from)));
}

}  // namespace

std::optional<std::size_t> lz4_decode(std::span<const std::uint8_t> in, std::span<std::uint8_t> out) {
    std::size_t i = 0, o = 0;  // the next byte to read, and the next byte to write
    for (;;) {
        if (i == in.size()) return std::nullopt;
        const std::uint8_t token = in[i++];

        std::size_t literals = token >> 4;
        if (!read_length(in, i, literals, out.size() - o)) return std::nullopt;
        if (literals > in.size() - i) return std::nullopt;
        std::copy_n(in.begin() + static_cast<std::ptrdiff_t>(i), literals, out.begin() + static_cast<std::ptrdiff_t>(o));
        i += literals;
        o += literals;
        if (i == in.size()) return o;  // the last sequence has no match

        if (in.size() - i < 2) return std::nullopt;
        const std::size_t distance = in[i] | std::size_t{in[i + 1]} << 8;
        i += 2;
        if (out.size() - o < 4) return std::nullopt;
        std::size_t match = token & 15;
        if (!read_length(in, i, match, out.size() - o - 4)) return std::nullopt;
        match += 4;
        if (distance == 0 || distance > o) return std::nullopt;
        for (const std::size_t end = o + match; o < end; ++o) out[o] = out[o - distance];  // it can read bytes that it has just written
    }
}

std::optional<std::size_t> lz4_decode_wild(std::span<const std::uint8_t> in, std::span<std::uint8_t> out) {
    std::size_t i = 0, o = 0;
    for (;;) {
        if (i == in.size()) return std::nullopt;
        const std::uint8_t token = in[i++];

        std::size_t literals = token >> 4;
        if (!read_length(in, i, literals, out.size() - o)) return std::nullopt;
        if (literals > in.size() - i) return std::nullopt;
        if (in.size() - i - literals >= 16 && out.size() - o - literals >= 16) {
            for (std::size_t c = 0; c < literals; c += 16) copy16(&out[o + c], &in[i + c]);  // up to 15 bytes too many
        } else if (literals > 0) {
            std::memcpy(&out[o], &in[i], literals);
        }
        i += literals;
        o += literals;
        if (i == in.size()) return o;

        if (in.size() - i < 2) return std::nullopt;
        std::size_t distance = in[i] | std::size_t{in[i + 1]} << 8;
        i += 2;
        if (out.size() - o < 4) return std::nullopt;
        std::size_t match = token & 15;
        if (!read_length(in, i, match, out.size() - o - 4)) return std::nullopt;
        match += 4;
        if (distance == 0 || distance > o) return std::nullopt;
        const std::size_t end = o + match;
        if (out.size() - end >= 16) {
            if (distance < 16) {
                // The copy repeats a short pattern. Write 16 bytes one at a time. After that, the
                // same bytes also stand at each multiple of the distance: take the first one that is 16 or more.
                for (std::size_t c = 0; c < 16; ++c, ++o) out[o] = out[o - distance];
                distance *= (15 + distance) / distance;
            }
            for (; o < end; o += 16) copy16(&out[o], &out[o - distance]);  // up to 15 bytes too many
            o = end;                                                        // the next copy writes over them
        } else {
            for (; o < end; ++o) out[o] = out[o - distance];
        }
    }
}

std::vector<std::uint8_t> lz4_encode(std::span<const std::uint8_t> in) {
    if (in.size() >= (std::uint64_t{1} << 32)) throw std::length_error("lz4_encode: input exceeds 4 GiB");
    std::vector<std::uint8_t> out;
    const auto put_length = [&](std::size_t length) {  // the bytes after a token with 15
        for (length -= 15; length >= 255; length -= 255) out.push_back(255);
        out.push_back(static_cast<std::uint8_t>(length));
    };
    const auto put = [&](std::size_t from, std::size_t literals, std::size_t distance, std::size_t match) {
        const std::size_t m = distance == 0 ? 0 : match - 4;
        out.push_back(static_cast<std::uint8_t>(std::min<std::size_t>(literals, 15) << 4 | std::min<std::size_t>(m, 15)));
        if (literals >= 15) put_length(literals);
        out.insert(out.end(), in.begin() + static_cast<std::ptrdiff_t>(from), in.begin() + static_cast<std::ptrdiff_t>(from + literals));
        if (distance == 0) return;
        out.push_back(static_cast<std::uint8_t>(distance));
        out.push_back(static_cast<std::uint8_t>(distance >> 8));
        if (m >= 15) put_length(m);
    };
    const auto four = [&](std::size_t p) {
        std::uint32_t x = 0;
        std::memcpy(&x, &in[p], 4);
        return x;
    };

    std::vector<std::uint32_t> last(std::size_t{1} << 14);  // for each hash of 4 bytes: the last place where they stood, plus 1
    std::size_t from = 0;                                   // the first byte that is not in the output yet
    // The format ends with literals: the last match begins at least 12 bytes before the end, and leaves 5 bytes.
    for (std::size_t p = 0; p + 12 <= in.size();) {
        std::uint32_t& place = last[four(p) * 2654435761u >> 18];
        const std::size_t old = place;
        place = static_cast<std::uint32_t>(p + 1);
        if (old == 0 || p + 1 - old > 65535 || four(old - 1) != four(p)) {
            ++p;
            continue;
        }
        std::size_t length = 4;
        while (p + length < in.size() - 5 && in[old - 1 + length] == in[p + length]) ++length;
        put(from, p - from, p + 1 - old, length);
        p += length;
        from = p;
    }
    put(from, in.size() - from, 0, 0);
    return out;
}

}  // namespace w37
