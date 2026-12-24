// Task 7: the quantum Fourier transform. The simple version has a gate for each pair of qubits.
#include "task_helpers.hpp"

namespace w49 {

void qft(std::span<Amplitude> state) { baseline::qft(state); }

}  // namespace w49
