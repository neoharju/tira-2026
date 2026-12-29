// Week 37: the functions that you write. Each one is in its own file
// (task1_csv.cpp, ...). The tests are in test.cpp and the speed goals in
// bench.cpp.
//
// All these functions read bytes that somebody else wrote. So there is one rule
// for all of them: the input can be anything. A function reads only the bytes of
// its input (the page after the last byte can be a page that the program cannot
// read), it writes only inside its output, and it tells the caller if the input
// is wrong. The contracts say where the caller makes a promise.
#pragma once
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string_view>

#include "data.hpp"
#include "exact.hpp"
#include "table.hpp"
#include "task2_strings.hpp"

namespace w37 {

// ---------------------------------------------------------------- Text

// The result of csv_index.
struct CsvIndex {
    std::size_t separators;  // how many positions the function wrote
    bool inside_quotes;      // true if the text ends inside quotes
    friend bool operator==(const CsvIndex&, const CsvIndex&) = default;
};

// Task 1. The positions of all commas and newlines of a CSV text that are not
// inside quotes, in increasing order. The first quote (") begins a quoted part,
// the next one ends it, and so on. Two quotes in a row inside a quoted part stand
// for one quote. For this function they are an end and a new beginning, with
// nothing in between. `inside_quotes` is true if the text begins inside quotes:
// a piece from the middle of a longer text can do that (task 8). `out` has room
// for text.size() positions, and text.size() < 2^32.
[[nodiscard]] CsvIndex csv_index(std::string_view text, bool inside_quotes, std::span<std::uint32_t> out);

// Task 2 is the class StringScanner in task2_strings.hpp. This function runs it
// over a text: bit i % 64 of mask[i / 64] is 1 if byte i is inside a string.
// mask.size() == (json.size() + 63) / 64, and the bits after the end of the text
// are 0. Returns false if the text ends inside a string. (json.cpp, given)
[[nodiscard]] bool string_mask(std::string_view json, std::span<std::uint64_t> mask);

// Task 3. The places of a JSON text where a parser must look, in increasing order:
//
// * each { } [ ] : and , that is not inside a string;
// * the quote that begins a string;
// * the first byte of a number, true, false or null. More exactly: call a byte
//   "other" if it is not inside a string, does not end a string, and is not one
//   of the six characters and not white space (space, tab, line feed, carriage
//   return). Each "other" byte whose neighbour before it is not "other" is one of
//   the places. In a wrong text this can be any byte.
//
// `out` has room for json.size() positions, and json.size() < 2^32. Returns the
// number of positions, or std::nullopt if the text ends inside a string.
[[nodiscard]] std::optional<std::size_t> json_index(std::string_view json, std::span<std::uint32_t> out);

// ---------------------------------------------------------------- Numbers

// Task 4. out[i] = the integer in field i. A correct field has 1 to 16 digits and
// nothing else. Returns false if a field is not correct (then `out` can contain
// anything). The caller promises begin <= end <= text.size() for each field, and
// out.size() == fields.size(). The function reads no byte before the first and
// after the last byte of `text`.
[[nodiscard]] bool parse_integers(std::string_view text, std::span<const Field> fields, std::span<std::uint64_t> out);

// Task 5. Reads a number in the form that JSON has: '-' or nothing; one or more
// digits; '.' and one or more digits, or nothing; 'e' or 'E', '+' or '-' or
// nothing, and one or more digits, or nothing. (Zeros in front are allowed here:
// 007 is 7.) Returns false if `text` is not such a number, from its first to its
// last byte.
//
// `value` becomes the double that is nearest to the number. If two are equally
// near, it is the one with the even mantissa. A number that is too large becomes
// infinity, and one that is too small becomes 0, with the sign of the text.
//
// The compiler refuses the functions of the library in this file (no_library.hpp).
// exact_double is there for the few numbers that need it: some of those with more
// than 19 digits. The tests count its calls.
[[nodiscard]] bool parse_double(std::string_view text, double& value);

// ---------------------------------------------------------------- Compressed integers

// Task 6. Unpacks out.size() integers of `bits` bits. Integer i is in the bits
// i * bits ... (i + 1) * bits - 1 of `packed`, and bit k is bit k % 8 of byte k / 8
// (the lowest bit of a byte is the first one, as in a Parquet file).
// out[i] = reference + integer i, modulo 2^32. Returns false if bits > 32, or if
// `packed` has fewer than (out.size() * bits + 7) / 8 bytes. If bits is 0, all
// integers are 0.
[[nodiscard]] bool unpack(std::span<const std::uint8_t> packed, unsigned bits, std::uint32_t reference, std::span<std::uint32_t> out);

// Task 6. values[i] = start + values[0] + ... + values[i], modulo 2^32, in place.
void prefix_sum(std::span<std::uint32_t> values, std::uint32_t start);

// Task 7. Decodes out.size() integers in the format Stream VByte. `in` begins with
// the control bytes, (out.size() + 3) / 4 of them, and then come the data bytes.
// The bits 2 * (i % 4) and 2 * (i % 4) + 1 of control byte i / 4 say how long
// integer i is: 0 means 1 byte, and 3 means 4 bytes. Its bytes come directly after
// those of integer i - 1, the lowest byte first. The bits of the last control byte
// that belong to no integer can be anything. Returns the number of bytes of `in`
// that the integers use, with the control bytes, or std::nullopt if `in` is too
// short.
[[nodiscard]] std::optional<std::size_t> svb_decode(std::span<const std::uint8_t> in, std::span<std::uint32_t> out);

// ---------------------------------------------------------------- A table

// Task 8. Reads a table of orders (table.hpp) with OpenMP threads
// (omp_get_max_threads()). The result is the same as with one thread
// (baseline::parse_orders), for each number of threads. Returns false if the text
// is not a correct table (then `out` can contain anything). text.size() < 2^32.
[[nodiscard]] bool parse_orders(std::string_view text, Orders& out);

// ---------------------------------------------------------------- Baselines

// Simple versions for comparison (baseline.cpp).
namespace baseline {
// One byte at a time, with a branch for each question.
[[nodiscard]] CsvIndex csv_index(std::string_view text, bool inside_quotes, std::span<std::uint32_t> out);
[[nodiscard]] bool string_mask(std::string_view json, std::span<std::uint64_t> mask);
[[nodiscard]] std::optional<std::size_t> json_index(std::string_view json, std::span<std::uint32_t> out);
// value = 10 * value + digit, one digit at a time.
[[nodiscard]] bool parse_integers(std::string_view text, std::span<const Field> fields, std::span<std::uint64_t> out);
// strtod of the C library on a null-terminated copy of `text`.
[[nodiscard]] bool parse_double(std::string_view text, double& value);
// One integer at a time, without a branch.
[[nodiscard]] bool unpack(std::span<const std::uint8_t> packed, unsigned bits, std::uint32_t reference, std::span<std::uint32_t> out);
void prefix_sum(std::span<std::uint32_t> values, std::uint32_t start);
[[nodiscard]] std::optional<std::size_t> svb_decode(std::span<const std::uint8_t> in, std::span<std::uint32_t> out);
// One thread, with your functions of tasks 1, 4 and 5.
[[nodiscard]] bool parse_orders(std::string_view text, Orders& out);
}  // namespace baseline

}  // namespace w37
