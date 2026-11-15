// Task 2: decode hexadecimal text with AVX2: 32 characters give 16 bytes. Now
// this decodes one character at a time with `if`s. Automatic vectorization is
// off for this file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w34 {

namespace {
// The value of a hexadecimal digit, or -1 if c is not a digit.
int digit(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}
}  // namespace

bool hex_decode(std::string_view hex, std::span<std::uint8_t> out) {
    if (hex.size() != 2 * out.size()) return false;
    for (std::size_t i = 0; i < out.size(); ++i) {
        const int high = digit(hex[2 * i]), low = digit(hex[2 * i + 1]);
        if (high < 0 || low < 0) return false;
        out[i] = static_cast<std::uint8_t>(high * 16 + low);
    }
    return true;
}

}  // namespace w34
