// Task 8: the GROUP BY of baseline::group_by with OpenMP threads. Each thread
// takes a morsel of rows when it is free, and adds the rows to its own table.
// At the end, the tables of the threads go into one result. Now this is the
// query of the baseline on one thread. Automatic vectorization is off for this
// file.
#include <omp.h>

#include <algorithm>
#include <atomic>

#include "tasks.hpp"

namespace w36 {

std::vector<Group> parallel_group_by(std::span<const std::uint64_t> keys, std::span<const std::int32_t> values,
                                     std::span<const std::int32_t> f, std::int32_t lo, std::int32_t hi) {
    return baseline::group_by(keys, values, f, lo, hi);
}

}  // namespace w36
