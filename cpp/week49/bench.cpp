// Speed goals for the tasks 1 to 4 and 6 to 8 of week 49. Run them in the release build: ./w49_bench [task]
// The tasks 1 and 2 have one thread, and all others use OMP_NUM_THREADS threads.
#include <cmath>
#include <numbers>
#include <random>
#include <string_view>
#include <vector>

#include "circuits.hpp"
#include "state.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w49;

namespace {

// True if both results are the same, except for rounding errors.
bool same(const State& a, const State& b) {
    double sum = 0;
#pragma omp parallel for reduction(+ : sum)
    for (std::size_t i = 0; i < a.size(); ++i) {
        const Amplitude d = a[i] - b[i];
        sum += double{d.re} * d.re + double{d.im} * d.im;
    }
    return std::sqrt(sum) < 1e-3;
}

// Both functions change the same state, and it's a new one in each round.
template <class Baseline, class Yours>
bool compare_on_states(std::string_view name, int qubits, Baseline baseline, Yours yours, int rounds, std::uint64_t salt, double goal) {
    State want(qubits), got(qubits);
    std::uint64_t round = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            // A few random numbers for each place are enough here. A state with 2^24 random numbers would take too long.
            const State few = random_state(10, seed);
            const auto scale = static_cast<float>(std::sqrt(static_cast<double>(few.size()) / static_cast<double>(want.size())));
#pragma omp parallel for schedule(static)
            for (std::size_t i = 0; i < want.size(); ++i) want[i] = got[i] = Amplitude{scale, 0} * few[(i ^ i >> 10 ^ i >> 20) & 1023];
            round = seed;
        },
        [&] { baseline(want, round); }, [&] { yours(got, round); }, [&] { return same(want, got); }, rounds, salt);
    return tira::report(name, t, goal);
}

// Two gates for each target, and the second one has a control. The state is in the L2 cache.
template <class Yours>
bool bench_gates_in_cache(std::string_view name, Yours yours, std::uint64_t salt, double goal) {
    const int qubits = 14;
    const auto all = [](State& state, std::uint64_t seed, auto one_gate) {
        for (int repeat = 0; repeat < 10; ++repeat)
            for (int target = 0; target < qubits; ++target) {
                const Matrix matrix = random_matrix(seed + static_cast<std::uint64_t>(target));
                one_gate(state, Gate{matrix, target});
                one_gate(state, Gate{matrix, target, bit((target + 1 + repeat) % qubits)});
            }
    };
    return compare_on_states(name, qubits, [&](State& s, std::uint64_t seed) { all(s, seed, baseline::apply); }, [&](State& s, std::uint64_t seed) { all(s, seed, yours); }, 9, salt, goal);
}
bool bench_gate() { return bench_gates_in_cache("task1 apply, 14 qubits", apply, 491, 1.4); }                // provisional
bool bench_gate_simd() { return bench_gates_in_cache("task2 apply_simd, 14 qubits", apply_simd, 492, 4.5); }  // provisional

// A state that's much larger than all caches.
bool bench_gate_parallel() {
    const auto all = [](State& state, std::uint64_t seed, auto one_gate) {
        for (const int target : {0, 6, 12, 18, 23}) one_gate(state, Gate{random_matrix(seed + static_cast<std::uint64_t>(target)), target});
    };
    return compare_on_states("task3 apply_parallel, 24 qubits", 24, [&](State& s, std::uint64_t seed) { all(s, seed, baseline::apply); },
                             [&](State& s, std::uint64_t seed) { all(s, seed, apply_parallel); }, 5, 493, 4.5);  // provisional
}

bool bench_circuit() {
    const auto circuit = [](std::uint64_t seed) { return grid_circuit(4, 6, 8, seed); };
    return compare_on_states("task4 run, 24 qubits, 268 gates", 24, [&](State& s, std::uint64_t seed) { baseline::run(s, circuit(seed)); },
                             [&](State& s, std::uint64_t seed) { run(s, circuit(seed)); }, 3, 494, 10.0);  // provisional
}

bool bench_grover() {
    const int qubits = 22, steps = 5;
    const auto marked = [](std::uint64_t seed) { return std::vector<std::uint64_t>{seed % bit(qubits)}; };
    return compare_on_states("task6 grover, 22 qubits, 5 steps", qubits, [&](State& s, std::uint64_t seed) { baseline::grover(s, marked(seed), steps); },
                             [&](State& s, std::uint64_t seed) { grover(s, marked(seed), steps); }, 3, 496, 50.0);  // provisional
}

bool bench_qft() {
    return compare_on_states("task7 qft, 23 qubits", 23, [](State& s, std::uint64_t) { baseline::qft(s); }, [](State& s, std::uint64_t) { qft(s); }, 3, 497, 50.0);  // provisional
}

bool bench_maxcut() {
    const int vertices = 22;
    double want = 0, got = 0;
    const auto angles = [](std::uint64_t seed) {
        std::mt19937_64 random(seed);
        std::uniform_real_distribution<double> angle(-1, 1);
        return std::vector<double>{angle(random), angle(random)};
    };
    const auto one = [&](State& s, std::uint64_t seed, auto function) { return function(s, random_graph(vertices, 3, seed), angles(seed + 1), angles(seed + 2)); };
    const bool ok = compare_on_states("task8 qaoa, 22 vertices, 2 layers", vertices, [&](State& s, std::uint64_t seed) { want = one(s, seed, baseline::qaoa); },
                                      [&](State& s, std::uint64_t seed) { got = one(s, seed, qaoa); }, 3, 498, 20.0);  // provisional
    if (std::abs(want - got) > 1e-2) std::println("task8: the expected cut is {:.3f}, but it should be {:.3f}", got, want);
    return ok && std::abs(want - got) <= 1e-2;
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_gate},
                             {"task2", bench_gate_simd},
                             {"task3", bench_gate_parallel},
                             {"task4", bench_circuit},
                             {"task6", bench_grover},
                             {"task7", bench_qft},
                             {"task8", bench_maxcut}}}
        .run(argc, argv);
}
