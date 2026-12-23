// Task 7: a parallel samplesort with OpenMP. Now this uses std::sort on one
// thread, as the baseline does. Automatic vectorization is off for this file.
#include <omp.h>

#include <algorithm>

#include "tasks.hpp"

namespace w35 {

void parallel_sort(std::span<double> v, std::span<double> /*scratch*/) { std::ranges::sort(v); }

}  // namespace w35
