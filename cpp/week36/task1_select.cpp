// Task 1: the selection vectors of a filter, without a branch that depends on
// the values. Now these are the loops of the baseline, with a branch for each
// row. Automatic vectorization is off for this file.
#include "tasks.hpp"

namespace w36 {

std::size_t select_range(std::span<const std::int32_t> col, std::int32_t lo, std::int32_t hi, std::span<std::uint16_t> sel) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < col.size(); ++i)
        if (col[i] >= lo && col[i] < hi) sel[k++] = static_cast<std::uint16_t>(i);
    return k;
}

std::size_t refine_range(std::span<const std::int32_t> col, std::span<const std::uint16_t> in, std::int32_t lo, std::int32_t hi,
                         std::span<std::uint16_t> out) {
    std::size_t k = 0;
    for (const std::uint16_t row : in)
        if (col[row] >= lo && col[row] < hi) out[k++] = row;
    return k;
}

}  // namespace w36
