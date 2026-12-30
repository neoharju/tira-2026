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

struct AlwaysTrue {
    bool operator()() const { return true; }
};

// Both functions change the same state, and inputs are prepared outside the timed lambdas.
template <class Prepare, class Baseline, class Yours, class ExtraCheck = AlwaysTrue>
bool compare_on_states(std::string_view name, int qubits, Prepare prepare, Baseline baseline, Yours yours, int rounds, std::uint64_t salt, double goal, ExtraCheck extra_check = {}) {
    State want(qubits), got(qubits);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            // A few random numbers for each place are enough here. A state with 2^24 random numbers would take too long.
            const State few = random_state(10, seed);
            const auto scale = static_cast<float>(std::sqrt(static_cast<double>(few.size()) / static_cast<double>(want.size())));
#pragma omp parallel for schedule(static)
            for (std::size_t i = 0; i < want.size(); ++i) want[i] = got[i] = Amplitude{scale, 0} * few[(i ^ i >> 10 ^ i >> 20) & 1023];
            prepare(seed);
        },
        [&] { baseline(want); }, [&] { yours(got); }, [&] { return same(want, got) && extra_check(); }, rounds, salt);
    return tira::report(name, t, goal);
}

// Two gates for each target, and the second one has a control. The state is in the L2 cache.
template <class Yours>
bool bench_gates_in_cache(std::string_view name, Yours yours, std::uint64_t salt, double goal) {
    const int qubits = 14;
    Circuit gates;
    const auto prepare = [&](std::uint64_t seed) {
        gates.clear();
        gates.reserve(10 * qubits * 2);
        for (int repeat = 0; repeat < 10; ++repeat)
            for (int target = 0; target < qubits; ++target) {
                const Matrix matrix = random_matrix(seed + static_cast<std::uint64_t>(target));
                gates.push_back(Gate{matrix, target});
                gates.push_back(Gate{matrix, target, bit((target + 1 + repeat) % qubits)});
            }
    };
    const auto all = [&](State& state, auto one_gate) {
        for (const Gate& gate : gates) one_gate(state, gate);
    };
    return compare_on_states(name, qubits, prepare, [&](State& s) { all(s, baseline::apply); }, [&](State& s) { all(s, yours); }, 10, salt, goal);
}
bool bench_gate() { return bench_gates_in_cache("task1 apply, 14 qubits", apply, 491, 1.4); }                // provisional
bool bench_gate_simd() { return bench_gates_in_cache("task2 apply_simd, 14 qubits", apply_simd, 492, 4.5); }  // provisional

// A state that's much larger than all caches.
bool bench_gate_parallel() {
    Circuit gates;
    const auto prepare = [&](std::uint64_t seed) {
        gates.clear();
        for (const int target : {0, 6, 12, 18, 23}) gates.push_back(Gate{random_matrix(seed + static_cast<std::uint64_t>(target)), target});
    };
    const auto all = [&](State& state, auto one_gate) {
        for (const Gate& gate : gates) one_gate(state, gate);
    };
    return compare_on_states("task3 apply_parallel, 24 qubits", 24, prepare, [&](State& s) { all(s, baseline::apply); },
                             [&](State& s) { all(s, apply_parallel); }, 6, 493, 4.5);  // provisional
}

bool bench_circuit() {
    Circuit circuit;
    return compare_on_states(
        "task4 run, 24 qubits, 268 gates", 24, [&](std::uint64_t seed) { circuit = grid_circuit(4, 6, 8, seed); }, [&](State& s) { baseline::run(s, circuit); },
        [&](State& s) { run(s, circuit); }, 4, 494, 10.0);  // provisional
}

bool bench_grover() {
    const int qubits = 22, steps = 5;
    std::vector<std::uint64_t> marked;
    return compare_on_states(
        "task6 grover, 22 qubits, 5 steps", qubits, [&](std::uint64_t seed) { marked = {seed % bit(qubits)}; },
        [&](State& s) { baseline::grover(s, marked, steps); }, [&](State& s) { grover(s, marked, steps); }, 4, 496, 50.0);  // provisional
}

bool bench_qft() {
    return compare_on_states("task7 qft, 23 qubits", 23, [](std::uint64_t) {}, [](State& s) { baseline::qft(s); }, [](State& s) { qft(s); }, 4, 497, 50.0);  // provisional
}

bool bench_maxcut() {
    const int vertices = 22;
    double want = 0, got = 0;
    Graph graph{vertices, {}};
    std::vector<double> gammas, betas;
    const auto angles = [](std::uint64_t seed) {
        std::mt19937_64 random(seed);
        std::uniform_real_distribution<double> angle(-1, 1);
        return std::vector<double>{angle(random), angle(random)};
    };
    const auto prepare = [&](std::uint64_t seed) {
        graph = random_graph(vertices, 3, seed);
        gammas = angles(seed + 1);
        betas = angles(seed + 2);
    };
    const auto check_cut = [&] {
        const bool ok = std::isfinite(got) && std::abs(want - got) <= 1e-2;
        if (!ok) std::println("task8: the expected cut is {:.3f}, but it should be {:.3f}", got, want);
        return ok;
    };
    return compare_on_states("task8 qaoa, 22 vertices, 2 layers", vertices, prepare, [&](State& s) { want = baseline::qaoa(s, graph, gammas, betas); },
                             [&](State& s) { got = qaoa(s, graph, gammas, betas); }, 4, 498, 20.0, check_cut);  // provisional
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
