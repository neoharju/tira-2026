// Task 5: from decimal digits to the nearest double.
//
// read_decimal is given: it checks the form of the number and gives w and q with
// value = w * 10^q. The second half is yours: the exact short cut for small
// numbers, the product with a power of five (powers.hpp) and its rounding, and the
// numbers with more than 19 digits. You can also make read_decimal faster, for
// example with the 8 digits at a time of task 4. Now each number goes to the slow
// exact function, and the test that counts its calls fails. The compiler refuses
// the functions of the standard library in this file (no_library.hpp).
// Automatic vectorization is off for this file.
#include <bit>
#include <cstdint>

#include "exact.hpp"
#include "powers.hpp"
#include "tasks.hpp"

namespace w37 {

namespace {

// The number is w * 10^q, with a minus sign in front if `negative` is true.
struct Decimal {
    std::uint64_t w;
    std::int64_t q;
    bool negative;
    bool cut;  // true if there are more than 19 digits: w has the first 19, and the number is between w * 10^q and (w + 1) * 10^q
};

bool is_digit(char c) { return c >= '0' && c <= '9'; }

// Returns false if the text does not have the form of a number.
bool read_decimal(std::string_view text, Decimal& d) {
    const char* p = text.data();
    const char* const end = p + text.size();
    d = {0, 0, p != end && *p == '-', false};
    if (d.negative) ++p;

    std::int64_t digits = 0;  // the digits in w: zeros in front do not count
    std::int64_t dropped = 0;  // the digits after the first 19
    const auto add = [&](char c) {
        if (digits < 19) {
            d.w = 10 * d.w + static_cast<std::uint64_t>(c - '0');
            digits += d.w != 0;
        } else {
            d.cut |= c != '0';
            ++dropped;
        }
    };
    const char* const first = p;
    for (; p != end && is_digit(*p); ++p) add(*p);
    if (p == first) return false;
    if (p != end && *p == '.') {
        const char* const fraction = ++p;
        for (; p != end && is_digit(*p); ++p) add(*p);
        if (p == fraction) return false;
        d.q = fraction - p;  // each digit after the point makes the value of w ten times too large
    }
    d.q += dropped;
    if (p != end && (*p == 'e' || *p == 'E')) {
        ++p;
        const bool minus = p != end && *p == '-';
        if (p != end && (*p == '-' || *p == '+')) ++p;
        const char* const exponent = p;
        std::int64_t e = 0;
        for (; p != end && is_digit(*p); ++p)
            if (e < 1'000'000'000'000) e = 10 * e + (*p - '0');  // a stranger can write an exponent with a million digits
        if (p == exponent) return false;
        d.q += minus ? -e : e;
    }
    return p == end;
}

}  // namespace

bool parse_double(std::string_view text, double& value) {
    Decimal d;
    if (!read_decimal(text, d)) return false;
    value = exact_double(text);
    return true;
}

}  // namespace w37
