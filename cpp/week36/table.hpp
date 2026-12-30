// Week 36: the table of the queries, in columns, and the layout of Apache Arrow
// for nulls. This file is given (you do not need to change it).
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

namespace w36 {

// The number of rows in a vector: the unit of work of the engine. DuckDB uses
// 2048 too. A selection vector of a batch fits in std::uint16_t.
inline constexpr std::size_t batch_size = 2048;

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

// A table of sales, as a struct of arrays: one column for each field. All
// columns have the same size.
struct Sales {
    std::vector<std::int32_t> day;       // the day of the sale: 0 ... 2555 (7 years)
    std::vector<std::int32_t> quantity;  // 1 ... 50
    std::vector<std::int32_t> price;     // the price of one item in cents: 100 ... 99,999
    std::vector<std::int32_t> discount;  // in per cent: 0 ... 10
    [[nodiscard]] std::size_t rows() const { return day.size(); }
};

[[nodiscard]] Sales make_sales(std::size_t rows, std::uint64_t seed);

// The query of tasks 1 and 2, in SQL:
//
//   SELECT SUM(price * quantity) FROM sales
//   WHERE day >= day_lo AND day < day_hi
//     AND quantity >= quantity_lo AND quantity < quantity_hi
//     AND discount >= discount_lo AND discount < discount_hi
struct Query {
    std::int32_t day_lo, day_hi, quantity_lo, quantity_hi, discount_lo, discount_hi;
};

// ---------------------------------------------------------------- Nulls
//
// A validity bitmap has one bit for each row, as in Apache Arrow: bit i % 8 of
// byte i / 8 is 1 if row i has a value, and 0 if the row is null. A bitmap of
// n rows has (n + 7) / 8 bytes.

[[nodiscard]] inline std::size_t bitmap_bytes(std::size_t rows) { return (rows + 7) / 8; }
[[nodiscard]] inline bool is_valid(std::span<const std::uint8_t> bits, std::size_t row) { return (bits[row / 8] >> (row % 8) & 1) != 0; }

}  // namespace w36
