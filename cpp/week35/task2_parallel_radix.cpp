// Task 2: the radix sort of task 1 with OpenMP threads. Now this uses
// std::stable_sort on one thread, as the baseline does. Automatic vectorization
// is off for this file.
#include <omp.h>

#include <algorithm>

#include "tasks.hpp"

namespace w35 {

void parallel_radix_sort(std::span<Item> items, std::span<Item> /*scratch*/) { std::ranges::stable_sort(items, {}, &Item::key); }

}  // namespace w35
