// Week 47: the functions that you write. Each one is in its own file (task1_filter.cu, ...). The tests are in test.cpp and the speed
// goals in bench.cpp. The columns are described in columns.hpp.
//
// All functions start kernels on the stream, and all spans are in the memory of the GPU. A function doesn't have to wait for its last
// kernel: the caller does this. You can make buffers for other data that you need, and use CUB. A table can have any number of rows, also
// 0, but less than 2^31.
#pragma once
#include <cstdint>
#include <cuda/buffer>
#include <cuda/std/span>
#include <cuda/stream>
#include <span>
#include <string_view>

#include "columns.hpp"

namespace w47 {

// Task 1. `selected` has one bit for each row. A row stays selected if its value is at least `low` and smaller than `high`. A row without
// a value doesn't stay. So with several calls, we get the rows that fulfil all conditions.
void filter(cuda::stream_ref stream, Column column, std::int32_t low, std::int32_t high, span<std::uint32_t> selected);

// The sum of a * b over all selected rows in which both columns have a value, and the number of these rows.
struct Total {
    std::int64_t sum;
    std::int64_t rows;
    friend bool operator==(const Total&, const Total&) = default;
};
[[nodiscard]] Total sum_of_products(cuda::stream_ref stream, Column a, Column b, span<const std::uint32_t> selected);

// Task 2. Copies the selected rows of some columns: results[c] gets the selected rows of columns[c], in the same order and without gaps. The
// results have places for all rows. The function returns the number of selected rows. The bits after the last one of them are 0 up to the
// end of the word. (The words and the values behind them don't matter.)
[[nodiscard]] std::uint32_t copy_rows(cuda::stream_ref stream, std::span<const Column> columns, span<const std::uint32_t> selected, std::span<const NewColumn> results);

// Task 3. A new column with the strings of the rows rows[0], rows[1] and so on. A row can come several times, and the new column has fewer
// than 2^32 characters.
[[nodiscard]] GpuStrings copy_strings(cuda::stream_ref stream, Strings strings, span<const std::uint32_t> rows);

// Task 4. The values of a packed column.
void unpack(cuda::stream_ref stream, Packed column, span<std::int32_t> values);

// Task 5. GROUP BY: one group for each different key, with the number of its rows and the sum, the minimum and the maximum of their
// values. The groups can have any order, and the function returns their number. `groups` has enough places for all of them, and
// no key is 0xffffffff.
struct Group {
    std::uint32_t key, count;
    std::int64_t sum;
    std::int32_t min, max;
    friend bool operator==(const Group&, const Group&) = default;
};
[[nodiscard]] std::uint32_t group_by(cuda::stream_ref stream, span<const std::uint32_t> keys, span<const std::int32_t> values, span<Group> groups);

// Task 6. An inner join: all pairs of a row of the small table and a row of the large table that have the same key, in any order. In both
// tables, a key can come many times, and it's never 0xffffffff.
struct RowPair {
    std::uint32_t small, large;
    friend auto operator<=>(const RowPair&, const RowPair&) = default;
};
[[nodiscard]] cuda::device_buffer<RowPair> join(cuda::stream_ref stream, span<const std::uint32_t> small, span<const std::uint32_t> large);

// Task 7. LIKE '%word%': the bit of a row is 1 if its string has these characters somewhere. The word has 1 to 32 characters, and
// `selected` has the words for all rows.
void find_word(cuda::stream_ref stream, Strings strings, std::string_view word, span<std::uint32_t> selected);

// Task 8. The query from columns.hpp. sums[c] is the result for the category c, and it's 0 if there are no such sales.
void revenue(cuda::stream_ref stream, PackedSales sales, Products products, const Query& query, span<std::int64_t> sums);

// Simple versions for comparison (baseline.cu). The benchmarks compare your speed with them. Most of them have one thread for each row.
namespace baseline {

void filter(cuda::stream_ref stream, Column column, std::int32_t low, std::int32_t high, span<std::uint32_t> selected);
[[nodiscard]] Total sum_of_products(cuda::stream_ref stream, Column a, Column b, span<const std::uint32_t> selected);
[[nodiscard]] std::uint32_t copy_rows(cuda::stream_ref stream, std::span<const Column> columns, span<const std::uint32_t> selected, std::span<const NewColumn> results);
[[nodiscard]] GpuStrings copy_strings(cuda::stream_ref stream, Strings strings, span<const std::uint32_t> rows);  // one thread for each string
void unpack(cuda::stream_ref stream, Packed column, span<std::int32_t> values);                    // one thread for each block of 1,024 rows
[[nodiscard]] std::uint32_t group_by(cuda::stream_ref stream, span<const std::uint32_t> keys, span<const std::int32_t> values, span<Group> groups);
[[nodiscard]] cuda::device_buffer<RowPair> join(cuda::stream_ref stream, span<const std::uint32_t> small, span<const std::uint32_t> large);
void find_word(cuda::stream_ref stream, Strings strings, std::string_view word, span<std::uint32_t> selected);  // one thread for each string

// The query with the simple versions of the tasks 1 to 7, one after the other.
void revenue(cuda::stream_ref stream, PackedSales sales, Products products, const Query& query, span<std::int64_t> sums);

}  // namespace baseline

}  // namespace w47
