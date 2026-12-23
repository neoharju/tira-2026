// The simple versions of the tasks 4 and 8, for the host.
#include <omp.h>

#include <algorithm>
#include <limits>
#include <vector>

#include "tasks.hpp"

namespace w42::baseline {

// Each core has its own part of the list. For each part we remember four numbers, and at the end we put the parts together.
std::int64_t best_sum(std::span<const std::int32_t> values) {
    constexpr std::int64_t none = std::numeric_limits<std::int64_t>::min() / 4;
    struct Part {
        std::int64_t sum = 0, left = none, right = none, best = none;
    };
    const std::size_t parts = static_cast<std::size_t>(omp_get_max_threads());
    std::vector<Part> of_core(parts);
#pragma omp parallel for schedule(static, 1)
    for (std::size_t p = 0; p < parts; ++p) {
        Part mine;
        for (const std::int64_t x : values.subspan(values.size() * p / parts, values.size() * (p + 1) / parts - values.size() * p / parts)) {
            mine.sum += x;
            mine.left = std::max(mine.left, mine.sum);
            mine.right = std::max(mine.right + x, x);
            mine.best = std::max(mine.best, mine.right);
        }
        of_core[p] = mine;
    }
    std::int64_t right = none, best = none;
    for (const Part& p : of_core) {
        best = std::max({best, p.best, right + p.left});
        right = std::max(right + p.sum, p.right);
    }
    return best;
}

bool depths(std::span<const char> text, std::span<std::int32_t> depth) {
    std::int32_t open = 0;
    bool right = true;
    for (std::size_t i = 0; i < text.size(); ++i) {
        const char c = text[i];
        if (c == '(' || c == '[') ++open;
        depth[i] = open;
        if (c == ')' || c == ']') right &= --open >= 0;
    }
    return right && open == 0;
}

}  // namespace w42::baseline
