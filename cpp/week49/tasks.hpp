// Week 49: the functions that you write for the CPU. Each one is in its own file (task1_gate.cpp, ...). Task 5 is for the GPU, and it's
// in gpu_tasks.hpp. The tests are in test.cpp and the speed goals in bench.cpp. States, gates and circuits are described in state.hpp.
//
// A state has at least one qubit, and all gates fit to it: the target and the controls are qubits of the state. Each result can have
// rounding errors.
#pragma once
#include <cstdint>
#include <span>

#include "circuits.hpp"
#include "state.hpp"

namespace w49 {

// Task 1. Changes the state with one gate, without a second array. The amplitudes that aren't in a pair of the gate keep their values.
void apply(std::span<Amplitude> state, const Gate& gate);

// Task 2. The same with AVX2, for each target and for all controls.
void apply_simd(std::span<Amplitude> state, const Gate& gate);

// Task 3. The same with all threads of OpenMP. For a small state, one thread is enough.
void apply_parallel(std::span<Amplitude> state, const Gate& gate);

// Task 4. Changes the state with all gates of the circuit. The result is the same as if the gates came one after the other, but the
// function goes over the memory as few times as possible. It uses all threads.
void run(std::span<Amplitude> state, const Circuit& circuit);

// Task 6. Steps of Grover's search, for any state at the beginning. Each step multiplies the marked amplitudes by -1, and then it replaces
// each amplitude a by 2 * mean - a, where `mean` is the mean of all amplitudes. The numbers in `marked` are sorted, and all are different.
void grover(std::span<Amplitude> state, std::span<const std::uint64_t> marked, int steps);

// Task 7. The quantum Fourier transform. With N amplitudes, the new amplitude y is the sum of state[x] * w^(x * y) over all x, divided by
// sqrt(N), and w = cos(2 pi / N) + i * sin(2 pi / N).
void qft(std::span<Amplitude> state);

// Task 8. QAOA for MaxCut. The state has one qubit for each vertex. At the beginning, all amplitudes become 1 / sqrt(N), whatever they were
// before. Then each layer first multiplies the amplitude z by cos(gamma * c) - i * sin(gamma * c), where c = cut(graph, z), and then it
// changes the state with rotate_x(2 * beta) for each qubit. The function returns the expected cut: the sum of |state[z]|^2 * cut(graph, z).
// There's one gamma and one beta for each layer. The ends of an edge are different, and two vertices have at most one edge between them.
[[nodiscard]] double qaoa(std::span<Amplitude> state, const Graph& graph, std::span<const double> gammas, std::span<const double> betas);

// Simple versions for comparison (baseline.cpp). The benchmarks compare your speed with them.
namespace baseline {

// Makes a second array with the old values, and then it calculates each new amplitude from two old ones. One thread.
void apply(std::span<Amplitude> state, const Gate& gate);

// The gates one after the other, each with all threads. The results of a gate go into a second array.
void run(std::span<Amplitude> state, const Circuit& circuit);

// The circuits of circuits.hpp, with the function `run` from above.
void grover(std::span<Amplitude> state, std::span<const std::uint64_t> marked, int steps);
void qft(std::span<Amplitude> state);
[[nodiscard]] double qaoa(std::span<Amplitude> state, const Graph& graph, std::span<const double> gammas, std::span<const double> betas);

}  // namespace baseline

}  // namespace w49
