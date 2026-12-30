// Week 34: the functions that you write. Each one is in its own file
// (task1_popcount.cpp, ...). The tests are in test.cpp and the speed goals in
// bench.cpp.
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <string_view>

#include "orders.hpp"

namespace w34 {

// True if this CPU can run the AVX-512 code of tasks 3 and 4.
[[nodiscard]] inline bool has_avx512() {
    __builtin_cpu_init();
    return __builtin_cpu_supports("avx512f") && __builtin_cpu_supports("avx512vl") && __builtin_cpu_supports("avx512bw") &&
           __builtin_cpu_supports("avx512dq");
}

// Task 1. The number of 1 bits in the words, with AVX2: _mm256_shuffle_epi8 as
// a table of 16 entries for each half of a byte.
[[nodiscard]] std::uint64_t count_bits(std::span<const std::uint64_t> words);

// Task 2. Decodes hexadecimal text with AVX2: each two characters of `hex` give
// one byte of `out`, the first character the high 4 bits. The digits are 0-9,
// a-f and A-F. Returns false if hex.size() is not 2 * out.size(), or if a
// character is not a digit (then the bytes of `out` can be anything).
[[nodiscard]] bool hex_decode(std::string_view hex, std::span<std::uint8_t> out);

// Task 3. Copies the values v with first <= v < last to `out`, in their
// sequence, with AVX-512 (compress). Returns their number. `out` has room for
// in.size() + 16 values, so the function can store a full register at each
// position. It does not read or write other memory.
[[nodiscard, gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] std::size_t filter(std::span<const std::int32_t> in, std::int32_t first,
                                                                                       std::int32_t last, std::span<std::int32_t> out);

// Task 4. The opposite of a filter, with AVX-512 (expand): a column with nulls
// is stored as its values that are not null, and one bit for each row. Bit
// (i % 8) of valid[i / 8] is 1 if row i has a value. out[i] is the next value of
// `values` for such a row, and `null` for the other rows. `values` has exactly
// as many values as the first out.size() bits have ones, and `valid` has
// (out.size() + 7) / 8 bytes. The function does not read or write other memory.
[[gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] void expand(std::span<const std::int32_t> values,
                                                                    std::span<const std::uint8_t> valid, std::int32_t null,
                                                                    std::span<std::int32_t> out);

// Task 5. A column that is stored as codes of a dictionary, with an AVX2
// gather: out[i] = price[codes[i]] * quantity[i]. The three arrays codes,
// quantity and out have the same size. The codes are input: returns false if a
// code is not below price.size() (then the values of `out` can be anything),
// and never reads outside `price`.
[[nodiscard]] bool decode(std::span<const std::uint32_t> codes, std::span<const float> quantity, std::span<const float> price,
                          std::span<float> out);

// Task 6. The orders as a struct of arrays, and a query on the columns with
// AVX2: the sum of `amount` of the orders with first_day <= day < last_day and
// quantity < max_quantity.
[[nodiscard]] Columns to_columns(std::span<const Order> orders);
[[nodiscard]] std::int64_t query(const Columns& columns, std::int32_t first_day, std::int32_t last_day, std::int32_t max_quantity);

// Task 7. The smallest and the largest value, with std::simd (C++26, <simd>):
// no intrinsics. For no values: {+infinity, -infinity}. The values are not NaN.
struct MinMax {
    float min, max;
    friend bool operator==(const MinMax&, const MinMax&) = default;
};
[[nodiscard]] MinMax min_max(std::span<const float> x);

// Task 8. The query of task 6 with std::simd: no intrinsics.
[[nodiscard]] std::int64_t query_simd(const Columns& columns, std::int32_t first_day, std::int32_t last_day, std::int32_t max_quantity);

// False if the build's standard library has no <simd> (probed by CMake).
// Then min_max and query_simd fall back to the baseline, and CTest marks their tests SKIPPED.
[[nodiscard]] bool has_std_simd();

// Simple versions for comparison (baseline.cpp): one value at a time.
namespace baseline {
[[nodiscard]] std::uint64_t count_bits(std::span<const std::uint64_t> words);  // the instruction popcnt for each word
[[nodiscard]] bool hex_decode(std::string_view hex, std::span<std::uint8_t> out);
[[nodiscard]] std::size_t filter(std::span<const std::int32_t> in, std::int32_t first, std::int32_t last, std::span<std::int32_t> out);
void expand(std::span<const std::int32_t> values, std::span<const std::uint8_t> valid, std::int32_t null,
            std::span<std::int32_t> out);
[[nodiscard]] bool decode(std::span<const std::uint32_t> codes, std::span<const float> quantity, std::span<const float> price,
                          std::span<float> out);
// The query on the array of structs.
[[nodiscard]] std::int64_t query(std::span<const Order> orders, std::int32_t first_day, std::int32_t last_day, std::int32_t max_quantity);
[[nodiscard]] MinMax min_max(std::span<const float> x);
}  // namespace baseline

}  // namespace w34
