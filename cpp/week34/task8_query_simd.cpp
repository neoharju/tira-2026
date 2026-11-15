// Task 8: the query of task 6 with std::simd. Do not use intrinsics. Now this
// handles one row at a time. This file is compiled as C++26, without automatic
// vectorization.
#include <simd>

#include "tasks.hpp"

namespace w34 {

std::int64_t query_simd(const Columns& columns, std::int32_t first_day, std::int32_t last_day, std::int32_t max_quantity) {
    std::int64_t total = 0;
    for (std::size_t i = 0; i < columns.day.size(); ++i) {
        if (columns.day[i] >= first_day && columns.day[i] < last_day && columns.quantity[i] < max_quantity) total += columns.amount[i];
    }
    return total;
}

}  // namespace w34
