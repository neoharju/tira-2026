// Task 8: a k-way merge with a loser tree. Now this is the merge of the
// baseline: a binary heap (std::priority_queue) of the next value of each run.
// Automatic vectorization is off for this file.
#include <functional>
#include <queue>
#include <utility>
#include <vector>

#include "tasks.hpp"

namespace w35 {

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

}  // namespace w35
