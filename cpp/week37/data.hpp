// Week 37: the inputs of the tests and of the benchmarks. This file is given
// (you do not need to change it).
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <string>
#include <vector>

namespace w37 {

// Fast random numbers for large inputs (xorshift64*).
struct Random {
    std::uint64_t s;
    explicit Random(std::uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ULL + 0x632BE59BD9B4E019ULL) {}
    std::uint64_t operator()() {
        s ^= s >> 12;
        s ^= s << 25;
        s ^= s >> 27;
        return s * 0x2545F4914F6CDD1DULL;
    }
    std::uint64_t below(std::uint64_t bound) { return (*this)() % bound; }
};

// A CSV table of orders with `rows` rows, about 56 bytes each (table.hpp has the
// format). Some notes contain commas, newlines and quotes.
[[nodiscard]] std::string make_orders(std::size_t rows, std::uint64_t seed);

// A JSON text: an array of `objects` objects with strings, numbers, true, false,
// null and small arrays, about 144 bytes each. Some strings contain escapes and
// letters that are not ASCII. The text is correct JSON and correct UTF-8.
[[nodiscard]] std::string make_json(std::size_t objects, std::uint64_t seed);

// One field of a text: its bytes are text[begin] ... text[end - 1].
struct Field {
    std::uint32_t begin, end;
};

// A text with one number on each line, and where the numbers are.
struct Column {
    std::string text;
    std::vector<Field> fields;
};

// Integers with 1 to 8 digits, all lengths equally often. Every 64th integer is
// longer (9 to 16 digits).
[[nodiscard]] Column make_integers(std::size_t n, std::uint64_t seed);

// Doubles between 0 and 1000 with 17 significant digits: 417.02200470257400.
[[nodiscard]] Column make_doubles(std::size_t n, std::uint64_t seed);

// Increasing numbers as in a posting list or a column of times. The gaps are
// below 2^bits.
[[nodiscard]] std::vector<std::uint32_t> make_increasing(std::size_t n, unsigned bits, std::uint64_t seed);

// ---------------------------------------------------------------- Encoders
//
// The writers of the two formats that tasks 6 and 7 read. Writing happens one
// time and reading many times, so these functions are simple and slow.

// Bit packing (task 6): integer i in the bits i * bits ... (i + 1) * bits - 1.
// All integers are smaller than 2^bits.
[[nodiscard]] std::vector<std::uint8_t> pack(std::span<const std::uint32_t> values, unsigned bits);

// Stream VByte (task 7): the control bytes, then the data bytes.
[[nodiscard]] std::vector<std::uint8_t> svb_encode(std::span<const std::uint32_t> values);

}  // namespace w37
