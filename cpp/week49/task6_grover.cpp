// Task 6: Grover's search. The simple version does each step with the gates of a quantum computer.
#include "task_helpers.hpp"

namespace w49 {

void grover(std::span<Amplitude> state, std::span<const std::uint64_t> marked, int steps) { baseline::grover(state, marked, steps); }

}  // namespace w49
