// Task 3: the index of a JSON text, 64 bytes at a time.
//
// Use your StringScanner of task 2 for the strings. Two table lookups (pshufb) and
// an AND say which bytes are one of the six characters { } [ ] : , and which are
// white space, as in the hexadecimal decoder of week 34. The rest is arithmetic
// with machine words. Now this is the loop of the baseline. Automatic
// vectorization is off for this file.
#include <bit>

#include "block.hpp"
#include "task2_strings.hpp"
#include "tasks.hpp"

namespace w37 {

std::optional<std::size_t> json_index(std::string_view json, std::span<std::uint32_t> out) {
    bool inside = false, escaped = false, other = false;
    std::size_t k = 0;
    for (std::size_t i = 0; i < json.size(); ++i) {
        const char c = json[i];
        const bool quote = c == '"' && !escaped;
        escaped = c == '\\' && !escaped;
        if (inside) {
            if (quote) inside = false;
            continue;
        }
        switch (c) {
            case '{': case '}': case '[': case ']': case ':': case ',':
                out[k++] = static_cast<std::uint32_t>(i);
                other = false;
                break;
            case ' ': case '\t': case '\n': case '\r':
                other = false;
                break;
            default:
                if (quote || !other) out[k++] = static_cast<std::uint32_t>(i);
                inside = quote;
                other = !quote;
        }
    }
    if (inside) return std::nullopt;
    return k;
}

}  // namespace w37
