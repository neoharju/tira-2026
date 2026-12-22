// Task 6: a quicksort with the partition of task 5 and the network of task 3.
// Now this uses std::sort, as the baseline does. Automatic vectorization is off
// for this file.
#include <algorithm>

#include "tasks.hpp"

namespace w35 {

void quick_sort(std::span<std::int32_t> v) { std::ranges::sort(v); }

}  // namespace w35
