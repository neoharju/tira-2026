#include <algorithm>
#include <cstddef>
#include <cstdint>

#include "tasks.hpp"

extern "C" {
std::uint64_t w50_cmov_unpredictable(const std::int64_t* a, const std::uint64_t* b,
                                     std::size_t n, std::int64_t thresh);
std::int64_t w50_branch_biased(const std::int64_t* a, std::size_t n, std::size_t* out_idx);
}

namespace w50 {

std::uint64_t select_unpredictable(std::span<const std::int64_t> a,
                                   std::span<const std::uint64_t> b,
                                   std::int64_t thresh) {
    return w50_cmov_unpredictable(a.data(), b.data(), std::min(a.size(), b.size()), thresh);
}

ArgMax argmax_biased(std::span<const std::int64_t> a) {
    if (a.empty()) return {};
    std::size_t idx = 0;
    const std::int64_t val = w50_branch_biased(a.data(), a.size(), &idx);
    return {val, idx};
}

}  // namespace w50
