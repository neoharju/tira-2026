// Task 5: a GROUP BY with an array in place of a hash table, for two columns
// with few values. Check each value against the statistics before it becomes
// an index. Now this is the baseline: a hash table on the key (a, b), and the
// statistics are not used. It cannot find wrong statistics. Automatic
// vectorization is off for this file.
#include <immintrin.h>

#include "baseline.hpp"
#include "tasks.hpp"

namespace w36 {

std::optional<std::vector<Group2>> perfect_group_by(std::span<const std::int32_t> a, Stats /*sa*/, std::span<const std::int32_t> b, Stats /*sb*/,
                                                    std::span<const std::int32_t> v) {
    return baseline::group_by2(a, b, v);
}

}  // namespace w36
