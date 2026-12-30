// Week 36: the functions that you write. Each one is in its own file
// (task1_select.cpp, ...). The tests are in test.cpp and the speed goals in
// bench.cpp.
#pragma once
#include <cstddef>
#include <cstdint>
#include <limits>
#include <optional>
#include <span>
#include <vector>

#include "table.hpp"
#include "task4_groups.hpp"

namespace w36 {

// True if this CPU can run the AVX-512 code of task 2.
[[nodiscard]] inline bool has_avx512() {
    __builtin_cpu_init();
    return __builtin_cpu_supports("avx512f") && __builtin_cpu_supports("avx512vl") && __builtin_cpu_supports("avx512bw") &&
           __builtin_cpu_supports("avx512dq");
}

// ---------------------------------------------------------------- Selection vectors
//
// A selection vector holds the numbers of the rows of a batch that are still
// in the query, in increasing sequence. A batch has at most batch_size rows.

// Task 1. The rows i of the batch with lo <= col[i] < hi. Writes their numbers
// to sel and returns how many there are. col.size() <= batch_size, and sel has
// room for col.size() numbers. No branch that depends on the values.
[[nodiscard]] std::size_t select_range(std::span<const std::int32_t> col, std::int32_t lo, std::int32_t hi, std::span<std::uint16_t> sel);

// Task 1. The rows of the selection vector `in` whose value is in the range:
// lo <= col[row] < hi. Writes their numbers to `out` and returns how many there
// are. `out` has room for in.size() numbers, and it can be the same array as
// `in`. No branch that depends on the values.
[[nodiscard]] std::size_t refine_range(std::span<const std::int32_t> col, std::span<const std::uint16_t> in, std::int32_t lo, std::int32_t hi,
                                       std::span<std::uint16_t> out);

// Task 2. The same as select_range, with AVX-512: a compare into a mask, and a
// compress of the row numbers. Call it only if has_avx512() is true. It does not
// read or write memory outside `col` and `sel`.
[[nodiscard, gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] std::size_t select_range_avx512(std::span<const std::int32_t> col, std::int32_t lo,
                                                                                                   std::int32_t hi, std::span<std::uint16_t> sel);

// Task 2. The same as select_range, with AVX2: a table in place of compress, for
// the CPUs without AVX-512.
[[nodiscard]] std::size_t select_range_avx2(std::span<const std::int32_t> col, std::int32_t lo, std::int32_t hi, std::span<std::uint16_t> sel);

// ---------------------------------------------------------------- Nulls

// Task 3. out[i] = a[i] + b[i] for all rows, with nulls. Bit i of a_valid is 1
// if a[i] has a value (table.hpp), and the same for b. Row i of the result has a
// value if a[i] and b[i] have values: out_valid gets these bits, and the bits of
// its last byte after the last row are 0. The values of `out` in the null rows
// can be anything. Returns false if the sum overflows in a row that has a
// value (then `out` and `out_valid` can be anything). The values of a and b in
// their null rows can be anything too, and an overflow there is not an error.
// a, b and out have the same size, and each bitmap has bitmap_bytes(a.size()).
[[nodiscard]] bool add_checked(std::span<const std::int32_t> a, std::span<const std::uint8_t> a_valid, std::span<const std::int32_t> b,
                               std::span<const std::uint8_t> b_valid, std::span<std::int32_t> out, std::span<std::uint8_t> out_valid);

// ---------------------------------------------------------------- Aggregation
//
// Task 4 is the class GroupTable in task4_groups.hpp.

// The statistics of a column: its smallest and its largest value. A file of
// Parquet keeps them for each part of a column, and many engines keep them as
// "zone maps". They come with the data, so they can be wrong.
struct Stats {
    std::int32_t min, max;
};

// One group of task 5.
struct Group2 {
    std::int32_t a, b;
    std::int64_t count, sum;
    friend bool operator==(const Group2&, const Group2&) = default;
};

// Task 5. SELECT a, b, COUNT(*), SUM(v) FROM t GROUP BY a, b ORDER BY a, b,
// with an array in place of a hash table. The engine calls this function only
// if the statistics say that there are few groups: sa.min <= sa.max,
// sb.min <= sb.max, and (sa.max - sa.min + 1) * (sb.max - sb.min + 1) <= 65536.
// Groups without rows are not in the result. The statistics can be wrong: if a
// value is outside its range, the function returns std::nullopt, and it never
// reads or writes outside its arrays. The three columns have the same size.
[[nodiscard]] std::optional<std::vector<Group2>> perfect_group_by(std::span<const std::int32_t> a, Stats sa, std::span<const std::int32_t> b, Stats sb,
                                                                  std::span<const std::int32_t> v);

// ---------------------------------------------------------------- Joins
//
// The build side has a primary key: each key occurs one time. A row of the
// probe side matches the build row with the same key, or no row. A join writes
// the matches as two arrays: probe_rows[k] matches build_rows[k]. The arrays
// have room for probe_keys.size() matches.

// Task 6. A hash join that probes its table in batches, with prefetch. The
// matches are in the sequence of the probe rows.
[[nodiscard]] std::size_t hash_join(std::span<const std::uint64_t> build_keys, std::span<const std::uint64_t> probe_keys,
                                    std::span<std::uint32_t> probe_rows, std::span<std::uint32_t> build_rows);

// Task 7. A radix-partitioned hash join. The matches can be in any sequence.
[[nodiscard]] std::size_t radix_join(std::span<const std::uint64_t> build_keys, std::span<const std::uint64_t> probe_keys,
                                     std::span<std::uint32_t> probe_rows, std::span<std::uint32_t> build_rows);

// ---------------------------------------------------------------- Morsels

// One group of the result of task 8.
struct Group {
    std::uint64_t key;
    std::int64_t count, sum;
    friend bool operator==(const Group&, const Group&) = default;
};

// Task 8. SELECT key, COUNT(*), SUM(value) FROM t WHERE lo <= f AND f < hi
// GROUP BY key, with OpenMP threads (omp_get_max_threads()) that take morsels
// of rows. The three columns have the same size. Returns the groups in any
// sequence.
[[nodiscard]] std::vector<Group> parallel_group_by(std::span<const std::uint64_t> keys, std::span<const std::int32_t> values,
                                                   std::span<const std::int32_t> f, std::int32_t lo, std::int32_t hi);

// ---------------------------------------------------------------- Baselines

// Simple versions for comparison (baseline.cpp).
namespace baseline {
// With a branch for each row.
[[nodiscard]] std::size_t select_range(std::span<const std::int32_t> col, std::int32_t lo, std::int32_t hi, std::span<std::uint16_t> sel);
[[nodiscard]] std::size_t refine_range(std::span<const std::int32_t> col, std::span<const std::uint16_t> in, std::int32_t lo, std::int32_t hi,
                                       std::span<std::uint16_t> out);
// One row at a time, with a branch on the bits.
[[nodiscard]] bool add_checked(std::span<const std::int32_t> a, std::span<const std::uint8_t> a_valid, std::span<const std::int32_t> b,
                               std::span<const std::uint8_t> b_valid, std::span<std::int32_t> out, std::span<std::uint8_t> out_valid);
// The query of task 5 with a hash table (std::unordered_map, baseline.hpp) on
// the key (a, b), as an engine does it without statistics.
[[nodiscard]] std::vector<Group2> group_by2(std::span<const std::int32_t> a, std::span<const std::int32_t> b, std::span<const std::int32_t> v);
// The classic hash join: a linked list for each bucket, and one probe after the other.
[[nodiscard]] std::size_t hash_join(std::span<const std::uint64_t> build_keys, std::span<const std::uint64_t> probe_keys,
                                    std::span<std::uint32_t> probe_rows, std::span<std::uint32_t> build_rows);
// The query of task 8 on one thread, with your GroupTable of task 4.
[[nodiscard]] std::vector<Group> group_by(std::span<const std::uint64_t> keys, std::span<const std::int32_t> values, std::span<const std::int32_t> f,
                                          std::int32_t lo, std::int32_t hi);
}  // namespace baseline

}  // namespace w36
