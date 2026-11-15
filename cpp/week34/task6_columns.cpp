// Task 6: the orders as a struct of arrays, and the query on the columns with
// AVX2. Now to_columns makes empty columns, and the query handles one row at a
// time. Automatic vectorization is off for this file.
#include <immintrin.h>

#include "tasks.hpp"

namespace w34 {

Columns to_columns(std::span<const Order> orders) {
    (void)orders;  // TODO
    return {};
}

std::int64_t query(const Columns& columns, std::int32_t first_day, std::int32_t last_day, std::int32_t max_quantity) {
    std::int64_t total = 0;
    for (std::size_t i = 0; i < columns.day.size(); ++i) {
        if (columns.day[i] >= first_day && columns.day[i] < last_day && columns.quantity[i] < max_quantity) total += columns.amount[i];
    }
    return total;
}

}  // namespace w34
