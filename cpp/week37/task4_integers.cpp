// Task 4: decimal integers, 8 digits at a time in one machine word.
//
// Read 8 bytes with std::memcpy (not after the end of the text), move the digits
// of a shorter number to the high end of the word with one shift, and check all
// bytes at the same time. Now this is the loop of the baseline: one digit after
// the other. Automatic vectorization is off for this file.
#include <cstring>

#include "tasks.hpp"

namespace w37 {

bool parse_integers(std::string_view text, std::span<const Field> fields, std::span<std::uint64_t> out) {
    for (std::size_t i = 0; i < fields.size(); ++i) {
        const Field f = fields[i];
        if (f.end == f.begin || f.end - f.begin > 16) return false;
        std::uint64_t value = 0;
        for (std::uint32_t p = f.begin; p < f.end; ++p) {
            const unsigned digit = static_cast<unsigned char>(text[p]) - unsigned{'0'};
            if (digit > 9) return false;
            value = 10 * value + digit;
        }
        out[i] = value;
    }
    return true;
}

}  // namespace w37
