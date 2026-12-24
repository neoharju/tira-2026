#include "circuits.hpp"

#include <algorithm>
#include <bit>
#include <cmath>
#include <numbers>
#include <random>

namespace w49 {

namespace {

using std::numbers::pi;

using Random = std::mt19937_64;
int random_below(Random& random, int n) { return std::uniform_int_distribution<int>(0, n - 1)(random); }
double random_angle(Random& random) { return std::uniform_real_distribution<double>(-pi, pi)(random); }

Amplitude to_amplitude(double re, double im) { return {static_cast<float>(re), static_cast<float>(im)}; }

// The rows of the matrix have the length 1, and they're orthogonal. So the change keeps the sum of the probabilities.
Matrix random_matrix(Random& random) {
    const double t = random_angle(random), u = random_angle(random), v = random_angle(random), w = random_angle(random);
    const double c = std::cos(t), s = std::sin(t);
    return {to_amplitude(c * std::cos(u), c * std::sin(u)), to_amplitude(s * std::cos(v), s * std::sin(v)),
            to_amplitude(-s * std::cos(w - v), -s * std::sin(w - v)), to_amplitude(c * std::cos(w - u), c * std::sin(w - u))};
}

}  // namespace

Matrix random_matrix(std::uint64_t seed) {
    Random random(seed);
    return random_matrix(random);
}

State random_state(int qubits, std::uint64_t seed) {
    Random random(seed);
    std::normal_distribution<double> normal;
    State state(qubits);
    double sum = 0;
    for (Amplitude& a : state) a = to_amplitude(normal(random), normal(random)), sum += double{a.re} * a.re + double{a.im} * a.im;
    const Amplitude scale = to_amplitude(1 / std::sqrt(sum), 0);
    for (Amplitude& a : state) a = scale * a;
    return state;
}

Circuit random_circuit(int qubits, int gates, int most_controls, std::uint64_t seed) {
    Random random(seed);
    Circuit circuit;
    for (int g = 0; g < gates; ++g) {
        const int kind = random_below(random, 8);
        const Matrix matrix = kind == 0 ? H : kind == 1 ? X : kind == 2 ? Z : kind == 3 ? phase(random_angle(random)) : random_matrix(random);
        Gate gate{matrix, random_below(random, qubits)};
        const int controls = random_below(random, std::min(most_controls, qubits - 1) + 1);
        while (std::popcount(gate.controls) < controls)
            if (const int q = random_below(random, qubits); q != gate.target) gate.controls |= bit(q);
        circuit.push_back(gate);
    }
    return circuit;
}

Circuit grid_circuit(int rows, int columns, int layers, std::uint64_t seed) {
    Random random(seed);
    Circuit circuit;
    const auto qubit = [&](int row, int column) { return row * columns + column; };
    for (int layer = 0; layer < layers; ++layer) {
        for (int q = 0; q < rows * columns; ++q) circuit.push_back({random_matrix(random), q});
        const bool along_rows = layer % 4 < 2;  // the pairs have two places next to each other in a row, or one above the other
        const int first = layer % 2;
        for (int row = along_rows ? 0 : first; row < rows; row += along_rows ? 1 : 2)
            for (int column = along_rows ? first : 0; column < columns; column += along_rows ? 2 : 1) {
                const int other_row = along_rows ? row : row + 1, other_column = along_rows ? column + 1 : column;
                if (other_row < rows && other_column < columns) circuit.push_back({Z, qubit(row, column), bit(qubit(other_row, other_column))});
            }
    }
    return circuit;
}

Circuit grover_step(int qubits, std::span<const std::uint64_t> marked) {
    const std::uint64_t all = bit(qubits) - 1;
    const Gate last{Z, 0, all & ~bit(0)};  // changes the sign of the last amplitude, whose number has a 1 in all bits
    Circuit circuit;
    const auto on_all = [&](const Matrix& matrix, std::uint64_t mask) {
        for (int q = 0; q < qubits; ++q)
            if (mask & bit(q)) circuit.push_back({matrix, q});
    };
    // X exchanges the amplitudes of each pair. With an X for each 0 in the marked number, its amplitude goes to the last place and back.
    for (const std::uint64_t number : marked) {
        on_all(X, ~number);
        circuit.push_back(last);
        on_all(X, ~number);
    }
    on_all(H, all);
    on_all(X, all);
    circuit.push_back(last);
    on_all(X, all);
    on_all(H, all);
    circuit.push_back({{{-1, 0}, {0, 0}, {0, 0}, {-1, 0}}, 0});  // without this gate, the result is a - 2 * mean
    return circuit;
}

Circuit qft_circuit(int qubits) {
    Circuit circuit;
    for (int q = qubits - 1; q >= 0; --q) {
        circuit.push_back({H, q});
        for (int lower = q - 1; lower >= 0; --lower) circuit.push_back({phase(pi / static_cast<double>(bit(q - lower))), q, bit(lower)});
    }
    // At the end, the qubits get the opposite order. Three X with a control exchange two qubits.
    for (int a = 0, b = qubits - 1; a < b; ++a, --b) {
        circuit.push_back({X, a, bit(b)});
        circuit.push_back({X, b, bit(a)});
        circuit.push_back({X, a, bit(b)});
    }
    return circuit;
}

Graph ring(int vertices) {
    Graph graph{vertices, {}};
    for (int v = 0; v < vertices; ++v) graph.edges.push_back({v, (v + 1) % vertices});
    return graph;
}

Graph random_graph(int vertices, int degree, std::uint64_t seed) {
    Random random(seed);
    // Each vertex is `degree` times in the list, and the neighbours in the shuffled list are the edges. If there's a loop or a double
    // edge, we shuffle again.
    std::vector<int> ends;
    for (int v = 0; v < vertices * degree; ++v) ends.push_back(v % vertices);
    for (;;) {
        std::ranges::shuffle(ends, random);
        Graph graph{vertices, {}};
        std::vector<std::uint64_t> neighbours(static_cast<std::size_t>(vertices));
        bool good = true;
        for (std::size_t i = 0; i < ends.size() && good; i += 2) {
            const int a = ends[i], b = ends[i + 1];
            std::uint64_t& of_a = neighbours[static_cast<std::size_t>(a)];
            good = a != b && !(of_a & bit(b));
            of_a |= bit(b), neighbours[static_cast<std::size_t>(b)] |= bit(a);
            graph.edges.push_back({a, b});
        }
        if (good) return graph;
    }
}

int cut(const Graph& graph, std::uint64_t sides) {
    int edges = 0;
    for (const Edge& e : graph.edges) edges += static_cast<int>((sides >> e.a ^ sides >> e.b) & 1);
    return edges;
}

Circuit qaoa_circuit(const Graph& graph, std::span<const double> gammas, std::span<const double> betas) {
    Circuit circuit;
    for (int v = 0; v < graph.vertices; ++v) circuit.push_back({H, v});
    for (std::size_t layer = 0; layer < gammas.size(); ++layer) {
        // For each edge, the bit b is first replaced by "the ends are on different sides", then it gets its phase, and then it's put back.
        for (const Edge& e : graph.edges) {
            circuit.push_back({X, e.b, bit(e.a)});
            circuit.push_back({phase(-gammas[layer]), e.b});
            circuit.push_back({X, e.b, bit(e.a)});
        }
        for (int v = 0; v < graph.vertices; ++v) circuit.push_back({rotate_x(2 * betas[layer]), v});
    }
    return circuit;
}

Angles best_angles(int layers, const std::function<double(std::span<const double>, std::span<const double>)>& expected) {
    Angles best{{}, {}, 0, 1};
    // In good solutions, the gammas become larger from layer to layer, and the betas become smaller.
    for (int layer = 0; layer < layers; ++layer) {
        const double part = (layer + 0.5) / layers;
        best.gammas.push_back(0.4 + 0.5 * part);
        best.betas.push_back(0.6 - 0.4 * part);
    }
    best.expected = expected(best.gammas, best.betas);
    for (double step = 0.1; step > 0.001; step /= 2) {
        for (bool better = true; better;) {
            better = false;
            for (std::vector<double>* angles : {&best.gammas, &best.betas})
                for (double& angle : *angles)
                    for (const double change : {step, -step}) {
                        const double before = angle;
                        angle += change;
                        ++best.calls;
                        if (const double now = expected(best.gammas, best.betas); now > best.expected + 1e-6) {
                            best.expected = now, better = true;
                            break;
                        }
                        angle = before;
                    }
        }
    }
    return best;
}

}  // namespace w49
