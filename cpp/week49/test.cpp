// Tests for the tasks 1 to 4 and 6 to 8 of week 49. Run the tests of one task with: ./w49_test -tc="task3*"
//
// The tests calculate each result again with doubles (exact.hpp), and small states are multiplied with full matrices. The functions that use
// threads run with 1 to 8 threads, and the preset tsan looks for races between them.
#include <doctest/doctest.h>
#include <omp.h>

#include <bit>
#include <cmath>
#include <numbers>
#include <numeric>
#include <random>
#include <vector>

#include "circuits.hpp"
#include "exact.hpp"
#include "state.hpp"
#include "tasks.hpp"

using namespace w49;
using exact::allowed;
using exact::distance;
using std::numbers::pi;

namespace {

using OneGate = void (*)(std::span<Amplitude>, const Gate&);

// Calls f with 1, 2, 3, 5 and 8 threads.
template <class F>
void with_threads(F f) {
    const int before = omp_get_max_threads();
    for (const int threads : {1, 2, 3, 5, 8}) {
        CAPTURE(threads);
        omp_set_num_threads(threads);
        f();
    }
    omp_set_num_threads(before);
}
// Each target and each set of controls for states with up to 6 qubits.
void compare_with_full_matrices(OneGate f) {
    std::uint64_t seed = 1;
    for (int qubits = 1; qubits <= 6; ++qubits)
        for (int target = 0; target < qubits; ++target)
            for (std::uint64_t controls = 0; controls < bit(qubits); ++controls) {
                if (controls & bit(target)) continue;
                CAPTURE(qubits); CAPTURE(target); CAPTURE(controls);
                const Gate gate{random_matrix(++seed), target, controls};
                State state = random_state(qubits, ++seed);
                const exact::Vector want = exact::full_product(gate, exact::vector(state));
                f(state, gate);
                REQUIRE(distance(state, want) <= allowed(1));
            }
}

// Larger states, with each target. There are 0, 2 or 4 controls, or all other qubits are controls, and then the gate has only one pair.
void compare_larger_states(OneGate f, std::initializer_list<int> sizes, bool threads = false) {
    std::mt19937_64 random(49);
    for (const int qubits : sizes)
        for (int target = 0; target < qubits; ++target)
            for (const int controls : {0, 2, 4, qubits - 1}) {
                Gate gate{random_matrix(random()), target};
                while (std::popcount(gate.controls) < controls)
                    if (const int q = static_cast<int>(random() % static_cast<unsigned>(qubits)); q != target) gate.controls |= bit(q);
                CAPTURE(qubits); CAPTURE(target); CAPTURE(gate.controls);
                const State before = random_state(qubits, random());
                const exact::Vector want = exact::product(gate, exact::vector(before));
                const auto compare = [&] {
                    State state(before);
                    f(state, gate);
                    REQUIRE(distance(state, want) <= allowed(1));
                };
                threads ? with_threads(compare) : compare();
            }
}

// The special matrices: with X, the result has no rounding errors at all.
void compare_special_gates(OneGate f) {
    const int qubits = 9;
    for (int target = 0; target < qubits; ++target)
        for (const Matrix& matrix : {H, X, Z, phase(0.3), rotate_x(1.7)}) {
            CAPTURE(target);
            State state = random_state(qubits, 77);
            const State before(state);
            f(state, {matrix, target});
            REQUIRE(distance(state, exact::product({matrix, target}, exact::vector(before))) <= allowed(1));
        }
}

// A gate and then its inverse give the old state, and the sum of the probabilities stays 1.
void go_there_and_back(OneGate f, int qubits) {
    const State before = random_state(qubits, 5);
    State state(before);
    const Circuit circuit = random_circuit(qubits, 60, 3, 6);
    for (const Gate& gate : circuit) {
        f(state, gate);
        REQUIRE(total_probability(state) == doctest::Approx(1).epsilon(1e-4));
    }
    CHECK(distance(state, exact::vector(before)) > 0.1);
    for (std::size_t g = circuit.size(); g-- > 0;) f(state, inverse(circuit[g]));
    CHECK(distance(state, exact::vector(before)) <= allowed(2 * circuit.size()));
}

// The gate must not change the amplitudes in which a control is 0, not even by a rounding error.
void look_at_the_others(OneGate f) {
    const int qubits = 10;
    for (int target = 0; target < qubits; ++target)
        for (int control = 0; control < qubits; ++control) {
            if (control == target) continue;
            CAPTURE(target); CAPTURE(control);
            State state = random_state(qubits, 8);
            const State before(state);
            f(state, {random_matrix(9), target, bit(control)});
            for (std::size_t i = 0; i < state.size(); ++i)
                if (!(i & bit(control))) REQUIRE(state[i] == before[i]);
        }
}

void run_and_compare(int qubits, const Circuit& circuit, std::uint64_t seed, bool threads = false) {
    const State before = random_state(qubits, seed);
    const exact::Vector want = exact::after(exact::vector(before), circuit);
    const auto compare = [&] {
        State state(before);
        run(state, circuit);
        REQUIRE(distance(state, want) <= allowed(circuit.size()));
    };
    threads ? with_threads(compare) : compare();
}

}  // namespace

// ---------------------------------------------------------------- The files that you get

TEST_CASE("task1 the types and the circuits that you get") {
    CHECK(sizeof(Amplitude) == 8);
    const State first(5);
    CHECK(first.size() == 32);
    CHECK(qubits_of(first) == 5);
    CHECK(total_probability(first) == 1);
    CHECK(measure(first, 0.99) == 0);
    for (const Matrix& m : {H, X, Z, phase(0.4), rotate_x(1.1), random_matrix(3)}) {
        State state = random_state(3, 4);
        const exact::Vector before = exact::vector(state);
        const Gate gate{m, 1, bit(2)};
        CHECK(distance(state, exact::after(before, {gate, inverse(gate)})) <= allowed(2));
    }
    CHECK(cut(ring(6), 0b010101) == 6);
    CHECK(cut(ring(6), 0b000111) == 2);
    const Graph graph = random_graph(14, 3, 5);
    CHECK(graph.edges.size() == 21);
}

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1 all gates of small states against full matrices") { compare_with_full_matrices(apply); }
TEST_CASE("task1 larger states") { compare_larger_states(apply, {7, 9, 12, 15}); }
TEST_CASE("task1 special gates") { compare_special_gates(apply); }
TEST_CASE("task1 a gate and its inverse") { go_there_and_back(apply, 11); }
TEST_CASE("task1 pairs with a control that is 0") { look_at_the_others(apply); }

// ---------------------------------------------------------------- Task 2

TEST_CASE("task2 all gates of small states against full matrices") { compare_with_full_matrices(apply_simd); }
TEST_CASE("task2 larger states") { compare_larger_states(apply_simd, {7, 9, 12, 15}); }
TEST_CASE("task2 special gates") { compare_special_gates(apply_simd); }
TEST_CASE("task2 a gate and its inverse") { go_there_and_back(apply_simd, 11); }
TEST_CASE("task2 pairs with a control that is 0") { look_at_the_others(apply_simd); }

// ---------------------------------------------------------------- Task 3

TEST_CASE("task3 all gates of small states against full matrices") { compare_with_full_matrices(apply_parallel); }
TEST_CASE("task3 larger states") { compare_larger_states(apply_parallel, {8, 12, 16}, true); }
TEST_CASE("task3 special gates") { compare_special_gates(apply_parallel); }
TEST_CASE("task3 a gate and its inverse") {
    with_threads([] { go_there_and_back(apply_parallel, 16); });
}
TEST_CASE("task3 pairs with a control that is 0") { look_at_the_others(apply_parallel); }

// ---------------------------------------------------------------- Task 4

TEST_CASE("task4 random circuits") {
    for (int qubits = 1; qubits <= 15; ++qubits)
        for (const int gates : {0, 1, 7, 100}) {
            CAPTURE(qubits); CAPTURE(gates);
            run_and_compare(qubits, random_circuit(qubits, gates, 3, static_cast<std::uint64_t>(qubits * 1000 + gates)), 1);
        }
}
TEST_CASE("task4 larger states") {
    run_and_compare(16, random_circuit(16, 60, 2, 11), 2, true);
    run_and_compare(18, grid_circuit(3, 6, 2, 12), 3, true);
}
TEST_CASE("task4 many gates") {
    run_and_compare(5, random_circuit(5, 2000, 4, 14), 7);
    run_and_compare(11, random_circuit(11, 600, 1, 15), 7);
}
TEST_CASE("task4 gates with many controls") {
    // Such a gate has more qubits than the L2 cache can hold.
    const int qubits = 18;
    Circuit circuit;
    for (int q = 0; q < qubits; ++q) circuit.push_back({H, q});
    for (int target = 0; target < qubits; target += 5) circuit.push_back({random_matrix(static_cast<std::uint64_t>(target)), target, (bit(qubits) - 1) & ~bit(target)});
    circuit.push_back({X, 17, bit(16) | bit(0)});
    circuit.push_back({phase(0.7), 0, bit(17) | bit(9)});
    for (int q = 0; q < qubits; ++q) circuit.push_back({H, q});
    run_and_compare(qubits, circuit, 4);
}
TEST_CASE("task4 the order of the gates") {
    // On the same qubit, H and X in another order give another result. The gates in between are on all other qubits.
    for (const int qubits : {6, 16}) {
        for (int q = 0; q < qubits; ++q) {
            CAPTURE(qubits); CAPTURE(q);
            const int other = (q + 1) % qubits;
            Circuit circuit{{H, q}, {rotate_x(0.5), other, bit(q)}, {X, q}, {phase(0.4), q, bit(other)}, {H, other}, {H, q}, {Z, other}, {X, q, bit(other)}};
            for (int p = 0; p < qubits; ++p)
                if (p != q && p != other) circuit.insert(circuit.begin() + p % 7, {random_matrix(static_cast<std::uint64_t>(p)), p});
            run_and_compare(qubits, circuit, 5);
        }
    }
}
TEST_CASE("task4 gates that only change phases") {
    std::mt19937_64 random(13);
    const int qubits = 17;
    Circuit circuit;
    for (int g = 0; g < 80; ++g) {
        const int target = static_cast<int>(random() % qubits), control = static_cast<int>(random() % qubits);
        circuit.push_back({phase(static_cast<double>(g)), target, control == target ? 0 : bit(control)});
        if (g % 20 == 10) circuit.push_back({H, target});
    }
    run_and_compare(qubits, circuit, 6);
}
TEST_CASE("task4 a circuit and its inverse") {
    const int qubits = 16;
    const Circuit circuit = grid_circuit(4, 4, 8, 7);
    Circuit back;
    for (std::size_t g = circuit.size(); g-- > 0;) back.push_back(inverse(circuit[g]));
    const State before = random_state(qubits, 8);
    State state(before);
    run(state, circuit);
    CHECK(total_probability(state) == doctest::Approx(1).epsilon(1e-4));
    CHECK(distance(state, exact::vector(before)) > 0.1);
    run(state, back);
    CHECK(distance(state, exact::vector(before)) <= allowed(2 * circuit.size()));
}

// ---------------------------------------------------------------- Task 6

namespace {

exact::Vector exact_grover(exact::Vector v, std::span<const std::uint64_t> marked, int steps) {
    for (int s = 0; s < steps; ++s) {
        for (const std::uint64_t i : marked) v[i] = -v[i];
        const exact::Number mean = std::accumulate(v.begin(), v.end(), exact::Number{}) / static_cast<double>(v.size());
        for (exact::Number& a : v) a = 2.0 * mean - a;
    }
    return v;
}

// Different sorted numbers below 2^qubits.
std::vector<std::uint64_t> random_marks(int qubits, std::size_t many, std::uint64_t seed) {
    std::vector<std::uint64_t> all(bit(qubits)), marks;
    std::iota(all.begin(), all.end(), 0u);
    std::mt19937_64 random(seed);
    std::ranges::sample(all, std::back_inserter(marks), static_cast<std::ptrdiff_t>(many), random);
    return marks;
}

State equal_amplitudes(int qubits) {
    State state(qubits);
    for (Amplitude& a : state) a = {static_cast<float>(1 / std::sqrt(static_cast<double>(state.size()))), 0};
    return state;
}

}  // namespace

TEST_CASE("task6 the circuit of a step is the same as the reflection") {
    for (int qubits = 1; qubits <= 5; ++qubits) {
        const std::vector<std::uint64_t> marked = random_marks(qubits, 1 + bit(qubits) / 8, 21);
        const exact::Vector before = exact::vector(random_state(qubits, 22));
        exact::Vector circuit = before;
        for (const Gate& gate : grover_step(qubits, marked)) circuit = exact::full_product(gate, circuit);
        const exact::Vector want = exact_grover(before, marked, 1);
        for (std::size_t i = 0; i < want.size(); ++i) REQUIRE(std::abs(circuit[i] - want[i]) < 1e-5);
    }
}
TEST_CASE("task6 random states") {
    const auto compare = [](int qubits, std::size_t many, int steps) {
        CAPTURE(qubits); CAPTURE(many); CAPTURE(steps);
        const std::vector<std::uint64_t> marked = random_marks(qubits, many, 23);
        State state = random_state(qubits, 24);
        const exact::Vector want = exact_grover(exact::vector(state), marked, steps);
        grover(state, marked, steps);
        REQUIRE(distance(state, want) <= allowed(static_cast<std::size_t>(steps) * 60));
    };
    for (const int steps : {0, 1, 2, 5}) {
        for (int qubits = 1; qubits <= 14; ++qubits)
            for (const std::size_t many : {0, 1, 2}) compare(qubits, many, steps);
        for (int qubits = 2; qubits <= 6; ++qubits) compare(qubits, bit(qubits) / 2 + 1, steps), compare(qubits, bit(qubits), steps);
    }
}
TEST_CASE("task6 the probability to find a marked number") {
    // With M marked numbers out of N and sin(t)^2 = M / N, it's sin((2 * steps + 1) * t)^2.
    for (const int qubits : {8, 12})
        for (const std::size_t many : {1, 3}) {
            const double t = std::asin(std::sqrt(static_cast<double>(many) / static_cast<double>(bit(qubits))));
            const std::vector<std::uint64_t> marked = random_marks(qubits, many, 25);
            for (const int steps : {1, 10, 24}) {
                CAPTURE(qubits); CAPTURE(many); CAPTURE(steps);
                State state = equal_amplitudes(qubits);
                grover(state, marked, steps);
                double found = 0;
                for (const std::uint64_t i : marked) found += probability(state[i]);
                CHECK(std::abs(found - std::pow(std::sin((2 * steps + 1) * t), 2)) < 1e-3);
                CHECK(total_probability(state) == doctest::Approx(1).epsilon(1e-3));
            }
        }
}
TEST_CASE("task6 with threads") {
    const std::vector<std::uint64_t> marked = random_marks(15, 3, 26);
    const State before = random_state(15, 27);
    const exact::Vector want = exact_grover(exact::vector(before), marked, 3);
    with_threads([&] {
        State state(before);
        grover(state, marked, 3);
        CHECK(distance(state, want) <= allowed(180));
    });
}

// ---------------------------------------------------------------- Task 7

namespace {

// The definition: N^2 products.
exact::Vector fourier_sum(const exact::Vector& v) {
    const std::size_t n = v.size();
    exact::Vector result(n);
    for (std::size_t y = 0; y < n; ++y) {
        for (std::size_t x = 0; x < n; ++x) result[y] += v[x] * std::polar(1.0, 2 * pi * static_cast<double>(x * y % n) / static_cast<double>(n));
        result[y] /= std::sqrt(static_cast<double>(n));
    }
    return result;
}

// An ordinary FFT with doubles: the transform of the even and of the odd places, and then one butterfly for each pair.
exact::Vector fft(const exact::Vector& v) {
    const std::size_t n = v.size(), half = n / 2;
    if (n == 1) return v;
    exact::Vector even(half), odd(half), result(n);
    for (std::size_t i = 0; i < half; ++i) even[i] = v[2 * i], odd[i] = v[2 * i + 1];
    even = fft(even), odd = fft(odd);
    for (std::size_t i = 0; i < half; ++i) {
        const exact::Number turned = odd[i] * std::polar(1.0, 2 * pi * static_cast<double>(i) / static_cast<double>(n));
        result[i] = (even[i] + turned) / std::sqrt(2.0), result[i + half] = (even[i] - turned) / std::sqrt(2.0);
    }
    return result;
}

}  // namespace

TEST_CASE("task7 small states against the definition") {
    for (int qubits = 1; qubits <= 9; ++qubits) {
        CAPTURE(qubits);
        State state = random_state(qubits, 31);
        const exact::Vector want = fourier_sum(exact::vector(state)), same = fft(exact::vector(state));
        for (std::size_t i = 0; i < want.size(); ++i) REQUIRE(std::abs(want[i] - same[i]) < 1e-12);
        qft(state);
        REQUIRE(distance(state, want) <= allowed(static_cast<std::size_t>(qubits * qubits)));
    }
}
TEST_CASE("task7 larger states against an FFT") {
    for (const int qubits : {10, 11, 12, 13, 14, 15, 16, 18}) {
        CAPTURE(qubits);
        State state = random_state(qubits, 32);
        const exact::Vector want = fft(exact::vector(state));
        qft(state);
        REQUIRE(distance(state, want) <= allowed(static_cast<std::size_t>(qubits * qubits)));
    }
}
TEST_CASE("task7 with threads") {
    const State before = random_state(17, 33);
    const exact::Vector want = fft(exact::vector(before));
    with_threads([&] {
        State state(before);
        qft(state);
        CHECK(distance(state, want) <= allowed(17 * 17));
    });
}
TEST_CASE("task7 a wave becomes one number") {
    // The amplitudes go s times around the circle, so the transform has all the probability at the place N - s.
    const int qubits = 14;
    const std::size_t n = bit(qubits);
    for (const std::size_t s : {std::size_t{1}, std::size_t{5}, n / 2, n - 3}) {
        CAPTURE(s);
        State state(qubits);
        for (std::size_t x = 0; x < n; ++x) {
            const exact::Number a = std::polar(1 / std::sqrt(static_cast<double>(n)), 2 * pi * static_cast<double>(x * s % n) / static_cast<double>(n));
            state[x] = {static_cast<float>(a.real()), static_cast<float>(a.imag())};
        }
        qft(state);
        CHECK(probability(state[n - s]) == doctest::Approx(1).epsilon(1e-4));
    }
}

// ---------------------------------------------------------------- Task 8

namespace {

// The definition of tasks.hpp.
exact::Vector exact_qaoa(const Graph& graph, std::span<const double> gammas, std::span<const double> betas, double& expected) {
    const std::size_t n = bit(graph.vertices);
    exact::Vector v(n, 1 / std::sqrt(static_cast<double>(n)));
    for (std::size_t layer = 0; layer < gammas.size(); ++layer) {
        for (std::size_t z = 0; z < n; ++z) v[z] *= std::polar(1.0, -gammas[layer] * cut(graph, z));
        for (int q = 0; q < graph.vertices; ++q) v = exact::product({rotate_x(2 * betas[layer]), q}, v);
    }
    expected = 0;
    for (std::size_t z = 0; z < n; ++z) expected += std::norm(v[z]) * cut(graph, z);
    return v;
}

std::vector<double> random_angles(int layers, std::uint64_t seed) {
    std::mt19937_64 random(seed);
    std::vector<double> angles;
    for (int l = 0; l < layers; ++l) angles.push_back(std::uniform_real_distribution<double>(-pi, pi)(random));
    return angles;
}

void compare_qaoa(const Graph& graph, int layers, std::uint64_t seed) {
    CAPTURE(graph.vertices); CAPTURE(graph.edges.size()); CAPTURE(layers);
    const std::vector<double> gammas = random_angles(layers, seed), betas = random_angles(layers, seed + 1);
    double want = 0;
    const exact::Vector want_state = exact_qaoa(graph, gammas, betas, want);
    State state = random_state(graph.vertices, seed);  // the function has to replace these values
    const double got = qaoa(state, graph, gammas, betas);
    const std::size_t gates = static_cast<std::size_t>(layers + 1) * (3 * graph.edges.size() + static_cast<std::size_t>(graph.vertices));
    REQUIRE(distance(state, want_state) <= allowed(gates));
    REQUIRE(std::abs(got - want) <= 1e-5 * static_cast<double>(graph.edges.size() + 1));
}

Graph complete(int vertices) {
    Graph graph{vertices, {}};
    for (int a = 0; a < vertices; ++a)
        for (int b = a + 1; b < vertices; ++b) graph.edges.push_back({b, a});
    return graph;
}

// The expected cut after one layer, from theorem 1 of Wang, Hadfield, Jiang and Rieffel (2018). It needs only the degrees and the number of
// triangles at each edge.
double one_layer(const Graph& graph, double gamma, double beta) {
    std::vector<std::uint64_t> neighbours(static_cast<std::size_t>(graph.vertices));
    for (const Edge& e : graph.edges) neighbours[static_cast<std::size_t>(e.a)] |= bit(e.b), neighbours[static_cast<std::size_t>(e.b)] |= bit(e.a);
    double sum = 0;
    for (const Edge& e : graph.edges) {
        const std::uint64_t a = neighbours[static_cast<std::size_t>(e.a)], b = neighbours[static_cast<std::size_t>(e.b)];
        const int d = std::popcount(a) - 1, f = std::popcount(b) - 1, triangles = std::popcount(a & b);
        sum += 0.5 + 0.25 * std::sin(4 * beta) * std::sin(gamma) * (std::pow(std::cos(gamma), d) + std::pow(std::cos(gamma), f)) -
               0.25 * std::pow(std::sin(2 * beta), 2) * std::pow(std::cos(gamma), d + f - 2 * triangles) * (1 - std::pow(std::cos(2 * gamma), triangles));
    }
    return sum;
}

}  // namespace

TEST_CASE("task8 small graphs against the definition") {
    for (int vertices = 3; vertices <= 10; ++vertices)
        for (int layers = 0; layers <= 3; ++layers) {
            compare_qaoa(ring(vertices), layers, 41);
            compare_qaoa(complete(vertices), layers, 42);
            if (vertices % 2 == 0) compare_qaoa(random_graph(vertices, 3, 43), layers, 44);
        }
}
TEST_CASE("task8 unusual graphs") {
    compare_qaoa({1, {}}, 2, 45);
    compare_qaoa({2, {{1, 0}}}, 2, 46);
    compare_qaoa({5, {}}, 2, 47);
    compare_qaoa({9, {{8, 0}, {0, 4}}}, 2, 48);  // most of the vertices have no edge
    Graph star{12, {}};
    for (int v = 0; v < 11; ++v) star.edges.push_back({11, v});
    compare_qaoa(star, 2, 49);
}
TEST_CASE("task8 larger graphs") {
    with_threads([] {
        compare_qaoa(random_graph(14, 3, 50), 2, 51);
        compare_qaoa(random_graph(16, 5, 52), 1, 53);
    });
}
TEST_CASE("task8 the formula for one layer") {
    for (const double gamma : {0.2, 0.7, -1.3})
        for (const double beta : {0.1, 0.4}) {
            const std::vector<double> gammas{gamma}, betas{beta};
            for (const Graph& graph : {ring(12), complete(8), random_graph(16, 3, 54), random_graph(12, 5, 55)}) {
                CAPTURE(gamma); CAPTURE(beta); CAPTURE(graph.edges.size());
                State state(graph.vertices);
                const double got = qaoa(state, graph, gammas, betas);
                CHECK(std::abs(got - one_layer(graph, gamma, beta)) <= 1e-5 * static_cast<double>(graph.edges.size()));
            }
        }
}
TEST_CASE("task8 a ring with one layer cuts three quarters of the edges") {
    const std::vector<double> gammas{pi / 4}, betas{pi / 8};
    State state(16);
    CHECK(qaoa(state, ring(16), gammas, betas) == doctest::Approx(12).epsilon(1e-5));
    CHECK(total_probability(state) == doctest::Approx(1).epsilon(1e-4));
}
TEST_CASE("task8 the best angles for a ring") {
    // For p layers and a ring with more than 2 p vertices, the best expected cut is (2 p + 1) / (2 p + 2) of all edges.
    const Graph graph = ring(10);
    State state(10);
    for (const int layers : {1, 2, 3}) {
        CAPTURE(layers);
        const Angles best = best_angles(layers, [&](auto gammas, auto betas) { return qaoa(state, graph, gammas, betas); });
        CHECK(best.expected == doctest::Approx(10.0 * (2 * layers + 1) / (2 * layers + 2)).epsilon(1e-3));
    }
}
