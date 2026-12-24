// Tests for task 5 of week 49, in the presets gpu and gpu-debug. Run them with: ./w49_test
//
// The tests calculate each result again on the CPU with doubles (exact.hpp). In the preset gpu-debug, the states are smaller.
#include <doctest/doctest.h>

#include <bit>
#include <cmath>
#include <random>
#include <vector>

#include "circuits.hpp"
#include "exact.hpp"
#include "gpu.hpp"
#include "gpu_tasks.hpp"
#include "state.hpp"

using namespace w49;
using exact::allowed;
using exact::distance;

namespace {

using Amplitudes = std::vector<Amplitude>;
using GpuState = cuda::std::span<Amplitude>;

// Copies the state to the GPU, calls f(stream, state) and copies the result back. There are other values before and after the state, and f
// must not change them.
template <class F>
Amplitudes on_gpu(const State& state, F f) {
    constexpr std::size_t around = 64;
    const Amplitude other{3, 4};
    cuda::stream stream{tira::gpu()};
    Amplitudes values(state.size() + 2 * around, other);
    std::ranges::copy(state, values.begin() + around);
    auto buffer = tira::to_gpu(stream, values);
    f(stream, GpuState(buffer.data() + around, state.size()));
    values = tira::to_host(stream, buffer);
    for (std::size_t i = 0; i < around; ++i) {
        REQUIRE(values[i] == other);
        REQUIRE(values[values.size() - 1 - i] == other);
    }
    return Amplitudes(values.begin() + around, values.end() - around);
}
Amplitudes with_gate(const State& state, const Gate& gate) {
    return on_gpu(state, [&](cuda::stream_ref stream, GpuState there) { apply(stream, there, gate); });
}
Amplitudes with_circuit(const State& state, const Circuit& circuit) {
    return on_gpu(state, [&](cuda::stream_ref stream, GpuState there) { run(stream, there, circuit); });
}

void run_and_compare(int qubits, const Circuit& circuit, std::uint64_t seed) {
    const State state = random_state(qubits, seed);
    REQUIRE(distance(with_circuit(state, circuit), exact::after(exact::vector(state), circuit)) <= allowed(circuit.size()));
}

}  // namespace

TEST_CASE("task5 one gate against full matrices") {
    std::uint64_t seed = 1;
    for (int qubits = 1; qubits <= (tira::checked ? 3 : 5); ++qubits)
        for (int target = 0; target < qubits; ++target)
            for (std::uint64_t controls = 0; controls < bit(qubits); ++controls) {
                if (controls & bit(target)) continue;
                CAPTURE(qubits); CAPTURE(target); CAPTURE(controls);
                const Gate gate{random_matrix(++seed), target, controls};
                const State state = random_state(qubits, ++seed);
                REQUIRE(distance(with_gate(state, gate), exact::full_product(gate, exact::vector(state))) <= allowed(1));
            }
}
TEST_CASE("task5 one gate on larger states") {
    std::mt19937_64 random(49);
    for (const int qubits : tira::checked ? std::vector{9, 13} : std::vector{8, 9, 10, 11, 12, 13, 16, 19})
        for (int target = 0; target < qubits; ++target)
            for (const int controls : {0, 3, qubits - 1}) {
                Gate gate{random_matrix(random()), target};
                while (std::popcount(gate.controls) < controls)
                    if (const int q = static_cast<int>(random() % static_cast<unsigned>(qubits)); q != target) gate.controls |= bit(q);
                CAPTURE(qubits); CAPTURE(target); CAPTURE(gate.controls);
                const State state = random_state(qubits, random());
                REQUIRE(distance(with_gate(state, gate), exact::product(gate, exact::vector(state))) <= allowed(1));
            }
}
TEST_CASE("task5 pairs with a control that is 0") {
    const int qubits = 9;
    const State before = random_state(qubits, 8);
    for (int target = 0; target < qubits; target += 2)
        for (int control = 1; control < qubits; control += 2) {
            CAPTURE(target); CAPTURE(control);
            const Amplitudes state = with_gate(before, {random_matrix(9), target, bit(control)});
            for (std::size_t i = 0; i < state.size(); ++i)
                if (!(i & bit(control))) REQUIRE(state[i] == before[i]);
        }
}
TEST_CASE("task5 a gate and its inverse") {
    const int qubits = 12;
    const State before = random_state(qubits, 5);
    const Circuit circuit = random_circuit(qubits, 30, 3, 6);
    const Amplitudes there = on_gpu(before, [&](cuda::stream_ref stream, GpuState state) {
        for (const Gate& gate : circuit) apply(stream, state, gate);
    });
    CHECK(total_probability(there) == doctest::Approx(1).epsilon(1e-4));
    CHECK(distance(there, exact::vector(before)) > 0.1);
    const Amplitudes back = on_gpu(State(there), [&](cuda::stream_ref stream, GpuState state) {
        for (std::size_t g = circuit.size(); g-- > 0;) apply(stream, state, inverse(circuit[g]));
    });
    CHECK(distance(back, exact::vector(before)) <= allowed(2 * circuit.size()));
}
TEST_CASE("task5 random circuits") {
    for (int qubits = 1; qubits <= 15; ++qubits)
        for (const int gates : {0, 1, 7, 80}) {
            CAPTURE(qubits); CAPTURE(gates);
            run_and_compare(qubits, random_circuit(qubits, gates, 3, static_cast<std::uint64_t>(qubits * 1000 + gates)), 1);
        }
}
TEST_CASE("task5 circuits on larger states") {
    if (tira::checked) {
        run_and_compare(15, grid_circuit(3, 5, 3, 10), 2);
        return;
    }
    run_and_compare(16, grid_circuit(4, 4, 8, 11), 2);
    run_and_compare(20, grid_circuit(4, 5, 2, 12), 3);
    run_and_compare(21, random_circuit(21, 40, 2, 13), 4);
}
TEST_CASE("task5 many gates") {
    run_and_compare(5, random_circuit(5, 2000, 4, 14), 7);
    run_and_compare(12, random_circuit(12, tira::checked ? 300 : 1500, 1, 15), 7);
}
TEST_CASE("task5 gates with many controls") {
    const int qubits = tira::checked ? 15 : 18;
    Circuit circuit;
    for (int q = 0; q < qubits; ++q) circuit.push_back({H, q});
    for (int target = 0; target < qubits; target += 5) circuit.push_back({random_matrix(static_cast<std::uint64_t>(target)), target, (bit(qubits) - 1) & ~bit(target)});
    circuit.push_back({X, qubits - 1, bit(qubits - 2) | bit(0)});
    circuit.push_back({phase(0.7), 0, bit(qubits - 1) | bit(9)});
    for (int q = 0; q < qubits; ++q) circuit.push_back({H, q});
    run_and_compare(qubits, circuit, 5);
}
TEST_CASE("task5 gates that only change phases") {
    std::mt19937_64 random(13);
    const int qubits = 15;
    Circuit circuit;
    for (int g = 0; g < 80; ++g) {
        const int target = static_cast<int>(random() % qubits), control = static_cast<int>(random() % qubits);
        circuit.push_back({phase(static_cast<double>(g)), target, control == target ? 0 : bit(control)});
        if (g % 20 == 10) circuit.push_back({H, target});
    }
    run_and_compare(qubits, circuit, 6);
}
TEST_CASE("task5 a circuit and its inverse") {
    const int qubits = 15;
    const Circuit circuit = grid_circuit(3, 5, 6, 7);
    Circuit back;
    for (std::size_t g = circuit.size(); g-- > 0;) back.push_back(inverse(circuit[g]));
    const State before = random_state(qubits, 8);
    const Amplitudes state = with_circuit(before, circuit);
    CHECK(total_probability(state) == doctest::Approx(1).epsilon(1e-4));
    CHECK(distance(state, exact::vector(before)) > 0.1);
    CHECK(distance(with_circuit(State(state), back), exact::vector(before)) <= allowed(2 * circuit.size()));
}
