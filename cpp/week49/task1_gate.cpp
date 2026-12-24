// Task 1: one gate, in place. The simple version copies the state, and then it calculates each amplitude alone. Automatic vectorization is
// off for this file.
#include "task_helpers.hpp"

namespace w49 {

void apply(std::span<Amplitude> state, const Gate& gate) { baseline::apply(state, gate); }

}  // namespace w49
