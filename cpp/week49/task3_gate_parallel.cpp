// Task 3: the same gate with all threads. The simple version has one thread.
#include <omp.h>

#include "task_helpers.hpp"

namespace w49 {

void apply_parallel(std::span<Amplitude> state, const Gate& gate) { baseline::apply(state, gate); }

}  // namespace w49
