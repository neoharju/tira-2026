// Task 1: a filter, and a sum of products. The simple versions have one thread for each word of the bitmap or for each row, and the
// products go to the memory before they are added up.
#include "task_helpers.hpp"

namespace w47 {

void filter(cuda::stream_ref stream, Column column, std::int32_t low, std::int32_t high, span<std::uint32_t> selected) { baseline::filter(stream, column, low, high, selected); }

Total sum_of_products(cuda::stream_ref stream, Column a, Column b, span<const std::uint32_t> selected) { return baseline::sum_of_products(stream, a, b, selected); }

}  // namespace w47
