// Week 35: the functions that you write. Each one is in its own file
// (task1_radix.cpp, ...). The tests are in test.cpp and the speed goals in
// bench.cpp.
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>

namespace w35 {

// True if this CPU can run the AVX-512 code of task 5.
[[nodiscard]] inline bool has_avx512() {
    __builtin_cpu_init();
    return __builtin_cpu_supports("avx512f") && __builtin_cpu_supports("avx512vl") && __builtin_cpu_supports("avx512bw") &&
           __builtin_cpu_supports("avx512dq");
}

// An item of tasks 1 and 2: a key, and a value that goes with it. In a
// database, the value is the number of a row. 8 bytes.
struct Item {
    std::uint32_t key;
    std::uint32_t value;
    friend bool operator==(const Item&, const Item&) = default;
};

// Task 1. Sorts the items by key with an LSD radix sort. The sort is stable:
// items with the same key keep their sequence. `scratch` has room for at least
// items.size() items. After the call, the items in `scratch` can be anything.
void radix_sort(std::span<Item> items, std::span<Item> scratch);

// Task 2. The same as task 1, with OpenMP threads (omp_get_max_threads()).
// No data races: the tests also run in the tsan preset.
void parallel_radix_sort(std::span<Item> items, std::span<Item> scratch);

// Task 3. Sorts at most 16 values (v.size() <= 16) with a sort network in two
// AVX2 registers. The function does not read or write memory outside `v`.
void sort16(std::span<std::int32_t> v);

// Task 4. Copies the values of `in` to `out` with AVX2: first all values
// < pivot, then all values >= pivot. The values in each of the two parts can
// be in any sequence. out.size() == in.size(). Returns the number of values
// < pivot. The function does not read or write memory outside `in` and `out`.
[[nodiscard]] std::size_t partition_copy(std::span<const std::int32_t> in, std::int32_t pivot, std::span<std::int32_t> out);

// Task 5. Moves the values of `v` with AVX2, so that the values < pivot come
// first and the values >= pivot after them. In place: the function uses no
// array of the size of `v`, only some registers and small buffers. Returns the
// number of values < pivot. It does not read or write memory outside `v`.
[[nodiscard]] std::size_t partition(std::span<std::int32_t> v, std::int32_t pivot);

// Task 5. The same function with AVX-512: compress in place of the table. Call
// it only if has_avx512() is true.
[[nodiscard, gnu::target("avx512f,avx512vl,avx512bw,avx512dq")]] std::size_t partition_avx512(std::span<std::int32_t> v, std::int32_t pivot);

// Task 6. Sorts the values: a quicksort with the partition of task 5 and the
// network of task 3. It must take O(n log n) time for each input, also for
// inputs that are made to make a quicksort slow.
void quick_sort(std::span<std::int32_t> v);

// Task 7. Sorts the values with a parallel samplesort and OpenMP threads
// (omp_get_max_threads()). The values are not NaN. `scratch` has room for at
// least v.size() values. After the call, its values can be anything.
void parallel_sort(std::span<double> v, std::span<double> scratch);

// Task 8. Merges sorted runs into `out` with a loser tree. Each run is sorted
// from the smallest value to the largest, and out.size() is the sum of the
// sizes of the runs. A run can be empty, and the values can be any 64-bit
// numbers, also the largest one.
void merge_runs(std::span<const std::span<const std::uint64_t>> runs, std::span<std::uint64_t> out);

// Simple versions for comparison (baseline.cpp).
namespace baseline {
void radix_sort(std::span<Item> items, std::span<Item> scratch);  // std::stable_sort
void sort16(std::span<std::int32_t> v);                           // std::sort: an insertion sort for 16 values
// One value at a time, without a branch that depends on the values.
[[nodiscard]] std::size_t partition_copy(std::span<const std::int32_t> in, std::int32_t pivot, std::span<std::int32_t> out);
[[nodiscard]] std::size_t partition(std::span<std::int32_t> v, std::int32_t pivot);  // std::partition
void quick_sort(std::span<std::int32_t> v);                            // std::sort
void parallel_sort(std::span<double> v, std::span<double> scratch);    // std::sort, one thread
void merge_runs(std::span<const std::span<const std::uint64_t>> runs, std::span<std::uint64_t> out);  // std::priority_queue
}  // namespace baseline

}  // namespace w35
