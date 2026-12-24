// Task 4: a whole circuit. In the simple version, each gate goes over the whole memory.
#include "groups.hpp"
#include "task_helpers.hpp"

namespace w49 {

void run(std::span<Amplitude> state, const Circuit& circuit) { baseline::run(state, circuit); }

}  // namespace w49
