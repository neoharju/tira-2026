// Simple versions of the week 35 tasks. The sort functions are those of the
// standard library, compiled with the normal options of the release preset.
#include <algorithm>
#include <functional>
#include <queue>
#include <utility>
#include <vector>

#include "tasks.hpp"

namespace w35::baseline {

// A merge sort. It uses a buffer of its own, not `scratch`.
void radix_sort(std::span<Item> items, std::span<Item> /*scratch*/) { std::ranges::stable_sort(items, {}, &Item::key); }

void sort16(std::span<std::int32_t> v) { std::ranges::sort(v); }

// Each value is written to the two ends. One of the two writes is in the
// correct place, and a later value overwrites the other one (chapter 35).
std::size_t partition_copy(std::span<const std::int32_t> in, std::int32_t pivot, std::span<std::int32_t> out) {
    std::size_t left = 0, right = in.size();
    for (const std::int32_t x : in) {
        out[left] = x;
        out[right - 1] = x;
        const bool small = x < pivot;
        left += small;
        right -= !small;
    }
    return left;
}

std::size_t partition(std::span<std::int32_t> v, std::int32_t pivot) {
    const auto middle = std::partition(v.begin(), v.end(), [pivot](std::int32_t x) { return x < pivot; });
    return static_cast<std::size_t>(middle - v.begin());
}

void quick_sort(std::span<std::int32_t> v) { std::ranges::sort(v); }

void parallel_sort(std::span<double> v, std::span<double> /*scratch*/) { std::ranges::sort(v); }

// A binary heap of the next value of each run.
void merge_runs(std::span<const std::span<const std::uint64_t>> runs, std::span<std::uint64_t> out) {
    using Head = std::pair<std::uint64_t, std::size_t>;  // the value, and the number of its run
    std::priority_queue<Head, std::vector<Head>, std::greater<>> heap;
    std::vector<std::size_t> next(runs.size(), 1);
    for (std::size_t r = 0; r < runs.size(); ++r)
        if (!runs[r].empty()) heap.emplace(runs[r][0], r);

    std::size_t k = 0;
    while (!heap.empty()) {
        const auto [value, r] = heap.top();
        heap.pop();
        out[k++] = value;
        if (next[r] < runs[r].size()) heap.emplace(runs[r][next[r]++], r);
    }
}

}  // namespace w35::baseline
