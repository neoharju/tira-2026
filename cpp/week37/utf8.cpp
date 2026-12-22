#include "utf8.hpp"

#include <immintrin.h>

#include <cstddef>
#include <cstdint>
#include <cstring>

namespace w37 {

namespace {

// The errors that two neighbouring bytes can show, one bit for each kind. Some
// errors need more than one bit, because an AND of three lookups must find them.
constexpr std::uint8_t too_short = 1 << 0;    // the first byte of a character, and no continuation byte after it
constexpr std::uint8_t too_long = 1 << 1;     // an ASCII byte, and a continuation byte after it
constexpr std::uint8_t overlong_3 = 1 << 2;   // E0 80 ... E0 9F: 3 bytes for a character that needs only 2
constexpr std::uint8_t too_large = 1 << 3;    // F4 90 and more: above U+10FFFF, the last character of Unicode
constexpr std::uint8_t surrogate = 1 << 4;    // ED A0 ... ED BF: these numbers belong to UTF-16
constexpr std::uint8_t overlong_2 = 1 << 5;   // C0 and C1: 2 bytes for an ASCII character
constexpr std::uint8_t overlong_4 = 1 << 6;   // F0 80 ... F0 8F: 4 bytes for a character that needs only 3
constexpr std::uint8_t too_large_8 = 1 << 6;  // F5 80 ... FF 8F: above U+10FFFF
constexpr std::uint8_t two_more = 1 << 7;     // two continuation bytes in a row: correct only in characters of 3 and 4 bytes

__m256i table(__m128i t) { return _mm256_broadcastsi128_si256(t); }
__m256i high_half(__m256i bytes) { return _mm256_and_si256(_mm256_srli_epi16(bytes, 4), _mm256_set1_epi8(0x0F)); }

// The bytes that stand n places before the bytes of `now`.
template <int n>
__m256i before(__m256i now, __m256i last) {
    return _mm256_alignr_epi8(now, _mm256_permute2x128_si256(last, now, 0x21), 16 - n);
}

__m256i errors_of_pairs(__m256i first, __m256i second) {
    constexpr auto c = [](int bits) { return static_cast<char>(bits); };
    constexpr int any = too_short | too_long | two_more;  // these three do not depend on the low bits of the first byte
    constexpr int large = any | too_large | too_large_8;
    const __m256i by_first_high = table(_mm_setr_epi8(
        c(too_long), c(too_long), c(too_long), c(too_long), c(too_long), c(too_long), c(too_long), c(too_long),  // 0 ... 7: ASCII
        c(two_more), c(two_more), c(two_more), c(two_more),                                                      // 8 ... B: a continuation
        c(too_short | overlong_2), c(too_short),                                                                 // C, D: 2 bytes
        c(too_short | overlong_3 | surrogate), c(too_short | too_large | too_large_8 | overlong_4)));            // E: 3 bytes, F: 4 bytes
    const __m256i by_first_low = table(_mm_setr_epi8(
        c(any | overlong_2 | overlong_3 | overlong_4), c(any | overlong_2), c(any), c(any), c(any | too_large), c(large), c(large), c(large),
        c(large), c(large), c(large), c(large), c(large), c(large | surrogate), c(large), c(large)));
    const __m256i by_second_high = table(_mm_setr_epi8(
        c(too_short), c(too_short), c(too_short), c(too_short), c(too_short), c(too_short), c(too_short), c(too_short),  // ASCII
        c(too_long | overlong_2 | two_more | overlong_3 | too_large_8 | overlong_4),                                     // 80 ... 8F
        c(too_long | overlong_2 | two_more | overlong_3 | too_large),                                                    // 90 ... 9F
        c(too_long | overlong_2 | two_more | surrogate | too_large), c(too_long | overlong_2 | two_more | surrogate | too_large),  // A0 ... BF
        c(too_short), c(too_short), c(too_short), c(too_short)));                                                        // a first byte
    const __m256i a = _mm256_shuffle_epi8(by_first_high, high_half(first));
    const __m256i b = _mm256_shuffle_epi8(by_first_low, _mm256_and_si256(first, _mm256_set1_epi8(0x0F)));
    const __m256i d = _mm256_shuffle_epi8(by_second_high, high_half(second));
    return _mm256_and_si256(_mm256_and_si256(a, b), d);
}

__m256i errors_of(__m256i now, __m256i last) {
    const __m256i pairs = errors_of_pairs(before<1>(now, last), now);
    // The third byte of a character with 3 or 4 bytes, and the fourth byte of one with 4 bytes, must be a
    // continuation byte after a continuation byte. A subtraction that stops at 0 finds the bytes that are large enough.
    const __m256i third = _mm256_subs_epu8(before<2>(now, last), _mm256_set1_epi8(0xE0 - 0x80));
    const __m256i fourth = _mm256_subs_epu8(before<3>(now, last), _mm256_set1_epi8(0xF0 - 0x80));
    const __m256i must = _mm256_and_si256(_mm256_or_si256(third, fourth), _mm256_set1_epi8(static_cast<char>(0x80)));
    return _mm256_xor_si256(must, pairs);  // two_more is bit 7: it must be there exactly where it has to be
}

}  // namespace

bool is_utf8(std::string_view text) {
    __m256i last = _mm256_setzero_si256(), error = last;
    std::size_t i = 0;
    const auto look = [&](__m256i now) {
        // Two blocks with only ASCII characters cannot be wrong.
        if (_mm256_movemask_epi8(_mm256_or_si256(now, last)) != 0) error = _mm256_or_si256(error, errors_of(now, last));
        last = now;
    };
    for (; i + 32 <= text.size(); i += 32) look(_mm256_loadu_si256(reinterpret_cast<const __m256i*>(text.data() + i)));
    // The last bytes, with zeros after them. A character that is not complete meets a zero, also if there are no last bytes.
    alignas(32) char rest[32] = {};
    if (i < text.size()) std::memcpy(rest, text.data() + i, text.size() - i);
    look(_mm256_load_si256(reinterpret_cast<const __m256i*>(rest)));
    return _mm256_testz_si256(error, error) != 0;
}

namespace baseline {

bool is_utf8(std::string_view text) {
    const auto byte = [&](std::size_t i) { return i < text.size() ? static_cast<unsigned char>(text[i]) : 0u; };
    for (std::size_t i = 0; i < text.size();) {
        const unsigned a = byte(i), b = byte(i + 1);
        const auto more = [&](std::size_t n) {  // the bytes i + 1 ... i + n are continuation bytes
            for (std::size_t k = 1; k <= n; ++k)
                if (byte(i + k) >> 6 != 2) return false;
            return true;
        };
        if (a < 0x80) i += 1;
        else if (a >= 0xC2 && a <= 0xDF && more(1)) i += 2;
        else if ((a & 0xF0) == 0xE0 && more(2) && !(a == 0xE0 && b < 0xA0) && !(a == 0xED && b >= 0xA0)) i += 3;
        else if (a >= 0xF0 && a <= 0xF4 && more(3) && !(a == 0xF0 && b < 0x90) && !(a == 0xF4 && b >= 0x90)) i += 4;
        else return false;
    }
    return true;
}

}  // namespace baseline

}  // namespace w37
