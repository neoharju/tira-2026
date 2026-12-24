// The simple versions. Automatic vectorization is off for this file.
#include <algorithm>
#include <utility>

#include "tasks.hpp"

namespace w49::baseline {

namespace {

// The new value of the amplitude i.
Amplitude new_value(const Amplitude* old, std::size_t i, const Gate& gate) {
    const Matrix& m = gate.matrix;
    const std::size_t target = bit(gate.target);
    if ((i & gate.controls) != gate.controls) return old[i];
    if (i & target) return m.c * old[i ^ target] + m.d * old[i];
    return m.a * old[i] + m.b * old[i ^ target];
}

}  // namespace

void apply(std::span<Amplitude> state, const Gate& gate) {
    const State old(state);
    for (std::size_t i = 0; i < state.size(); ++i) state[i] = new_value(old.data(), i, gate);
}

void run(std::span<Amplitude> state, const Circuit& circuit) {
    const std::size_t n = state.size();
    State second(state);
    Amplitude *from = state.data(), *to = second.data();
    for (const Gate& gate : circuit) {
#pragma omp parallel for schedule(static) if (n >= 1 << 14)
        for (std::size_t i = 0; i < n; ++i) to[i] = new_value(from, i, gate);
        std::swap(from, to);
    }
    if (from != state.data()) std::ranges::copy(second, state.begin());
}

void grover(std::span<Amplitude> state, std::span<const std::uint64_t> marked, int steps) {
    const Circuit step = grover_step(qubits_of(state), marked);
    for (int s = 0; s < steps; ++s) baseline::run(state, step);
}

void qft(std::span<Amplitude> state) { baseline::run(state, qft_circuit(qubits_of(state))); }

double qaoa(std::span<Amplitude> state, const Graph& graph, std::span<const double> gammas, std::span<const double> betas) {
    const std::size_t n = state.size();
    std::ranges::copy(State(graph.vertices), state.begin());
    baseline::run(state, qaoa_circuit(graph, gammas, betas));
    double expected = 0;
#pragma omp parallel for schedule(static) reduction(+ : expected) if (n >= 1 << 14)
    for (std::size_t z = 0; z < n; ++z) expected += double{probability(state[z])} * cut(graph, z);
    return expected;
}

}  // namespace w49::baseline
