// Task 2: which bytes of a JSON text are inside strings, 64 bytes at a time.
//
// A quote ends a string only if it is not escaped, and a byte is escaped if an odd
// number of backslashes stands directly before it. Change the inside of the class
// as you like. Keep its public functions: string_mask (json.cpp), the tests and
// your task 3 use them. Now `next` looks at one byte after the other. Automatic
// vectorization is off for the files that include this one.
#pragma once
#include <cstdint>

#include "block.hpp"

namespace w37 {

// The answer for one block. Bit i belongs to byte i.
struct Strings {
    std::uint64_t quotes;  // the quotes that begin or end a string, without the escaped ones
    std::uint64_t inside;  // the bytes inside a string: its first quote is inside, its last quote is not
};

class StringScanner {
public:
    // Looks at the next 64 bytes of the text. The blocks of a text come one after
    // another, and a string or a row of backslashes can go over the border.
    [[nodiscard]] Strings next(const Block& block) {
        const std::uint64_t backslash = block.equal('\\'), quote = block.equal('"');
        Strings s{0, 0};
        for (int i = 0; i < 64; ++i) {
            const std::uint64_t bit = std::uint64_t{1} << i;
            const bool is_quote = (quote & bit) != 0 && !escaped_;
            escaped_ = (backslash & bit) != 0 && !escaped_;
            if (is_quote) {
                s.quotes |= bit;
                inside_ = !inside_;
            }
            if (inside_) s.inside |= bit;
        }
        return s;
    }

    // True if the text up to here ends inside a string.
    [[nodiscard]] bool inside() const { return inside_; }

private:
    bool inside_ = false;   // the last block ended inside a string
    bool escaped_ = false;  // the first byte of the next block is escaped
};

}  // namespace w37
