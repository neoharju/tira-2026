// Week 43: the functions that you write. Each one is in its own file (task1_histograms.cu, ...). The tests are in
// test.cpp and the speed goals in bench.cpp.
//
// All functions with a stream start kernels on it. All spans of these functions are in the memory of the GPU. A
// function without a result doesn't have to wait for its kernels: the caller does this. A function that returns a
// number has to wait, because the number is needed on the host. No array has more than 2^30 - 1 values.
//
// In the tasks 1 to 5, you can use the scans and reductions of CUB, but not its histograms, sorts and merges. In task 8,
// you can use everything.
#pragma once
#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>
#include <span>

#include "table.hpp"

namespace w43 {

using cuda::std::span;

// Task 1. The histograms of the four bytes of all keys: counts[256 * d + b] is the number of keys whose byte d is b. The
// byte 0 has the lowest 8 bits. counts has 1,024 places, and it can have any values at the beginning.
void histograms(cuda::stream_ref stream, span<const std::uint32_t> keys, span<std::uint32_t> counts);

// Task 2. One pass of a radix sort: `out` has the keys in the order of their byte `digit` (0 to 3). Keys with the same byte
// stay in the order that they have in `in`. in and out are different arrays.
void sort_by_digit(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out);

// Task 3. The same as task 2, but for each tile of 4,096 keys alone: the first 4,096 keys come to the first 4,096 places,
// and so on. The last tile can have fewer keys.
inline constexpr int tile_size = 4096;
void sort_tiles(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out);

// Task 4. Sorts the keys. `other` is memory for as many keys. It can have any values at the beginning and at the end.
void radix_sort(cuda::stream_ref stream, span<std::uint32_t> keys, span<std::uint32_t> other);

// Task 5. Merges two sorted arrays into one. The items are in the order of their keys, and the values don't matter for the
// order. Items with the same key come in this order: first the ones of a, then the ones of b, and in each of them the
// order stays the same. out has room for exactly all items. a or b (or both) can be empty.
struct alignas(8) Item {
    std::uint32_t key, value;
    friend bool operator==(const Item&, const Item&) = default;
};
void merge(cuda::stream_ref stream, span<const Item> a, span<const Item> b, span<Item> out);

// Task 6. Puts all pairs into the table (see table.hpp). The table can have pairs from earlier calls. A key can come
// several times, also in the table already: then the pair with the smallest value stays. The key 0xffffffff doesn't
// occur. The table always has at least one empty slot, also at the end.
void insert(cuda::stream_ref stream, span<const Slot> pairs, span<Slot> table);

// Task 7. values[i] is the value of keys[i] in the table, or not_found if the table doesn't have this key.
inline constexpr std::uint32_t not_found = ~std::uint32_t{0};
void find(cuda::stream_ref stream, span<const Slot> table, span<const std::uint32_t> keys, span<std::uint32_t> values);

// Task 8. How often does each key occur? `groups` gets one pair (key, number) for each different key, in the order of the
// keys, and the function returns the number of these pairs. groups has room for at least as many pairs as there are
// different keys, and its other places can have any values at the end. The key 0xffffffff doesn't occur.
[[nodiscard]] std::size_t count_groups(cuda::stream_ref stream, span<const std::uint32_t> keys, span<Slot> groups);

// Simple versions for comparison (baseline.cu and baseline.cpp). The benchmarks compare your speed with them.
namespace baseline {
void histograms(cuda::stream_ref stream, span<const std::uint32_t> keys, span<std::uint32_t> counts);
void sort_by_digit(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out);
void sort_tiles(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out);
void library_sort(cuda::stream_ref stream, span<std::uint32_t> keys, span<std::uint32_t> other);  // the radix sort of CUB
void merge(cuda::stream_ref stream, span<const Item> a, span<const Item> b, span<Item> out);
void insert(std::span<const Slot> pairs, std::span<Slot> table);  // on the host, with all cores
// A table without buckets: each step of a path goes to another slot, and the slots of a path aren't neighbours.
void insert_without_buckets(std::span<const Slot> pairs, std::span<Slot> table);  // on the host, with all cores
void find_without_buckets(cuda::stream_ref stream, span<const Slot> table, span<const std::uint32_t> keys, span<std::uint32_t> values);
[[nodiscard]] std::size_t count_groups(cuda::stream_ref stream, span<const std::uint32_t> keys, span<Slot> groups);
}  // namespace baseline

}  // namespace w43
