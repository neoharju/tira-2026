// The build uses this file in place of task7_min_max.cpp and
// task8_query_simd.cpp if the compiler has no <simd> (it needs GCC 16).
#include "tasks.hpp"

namespace w34 {

bool has_std_simd() { return false; }
MinMax min_max(std::span<const float> x) { return baseline::min_max(x); }
std::int64_t query_simd(const Columns& columns, std::int32_t first_day, std::int32_t last_day, std::int32_t max_quantity) {
    return query(columns, first_day, last_day, max_quantity);
}

}  // namespace w34
