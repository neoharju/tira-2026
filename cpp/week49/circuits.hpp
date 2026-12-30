// The circuits of week 49: random ones for the tests and the benchmarks, and the circuits of the algorithms in the tasks 6 to 8.
#pragma once
#include <cstdint>
#include <functional>
#include <span>
#include <vector>

#include "state.hpp"

namespace w49 {

// ---------------------------------------------------------------- Random circuits

// A random state: the sum of its probabilities is 1.
[[nodiscard]] State random_state(int qubits, std::uint64_t seed);

// A random matrix that keeps the sum of the probabilities (a unitary matrix).
[[nodiscard]] Matrix random_matrix(std::uint64_t seed);

// Random gates. Each one has a random matrix or one of H, X, Z and phase(...), a random target, and between 0 and `most_controls`
// controls.
[[nodiscard]] Circuit random_circuit(int qubits, int gates, int most_controls, std::uint64_t seed);

// The qubits are the places of a grid. Each layer has a random gate for each qubit, and then a Z with one control for many pairs of
// neighbours in the grid: in the layers 0, 1, 2, 3, 4 and so on, these are other pairs, and after 4 layers each pair had its turn.
[[nodiscard]] Circuit grid_circuit(int rows, int columns, int layers, std::uint64_t seed);

// ---------------------------------------------------------------- Grover's search (task 6)

// One step of the search. For each marked number, its first part multiplies the amplitude with this number by -1. The second part replaces
// each amplitude a by 2 * mean - a, where `mean` is the mean of all amplitudes.
[[nodiscard]] Circuit grover_step(int qubits, std::span<const std::uint64_t> marked);

// ---------------------------------------------------------------- The quantum Fourier transform (task 7)

[[nodiscard]] Circuit qft_circuit(int qubits);

// ---------------------------------------------------------------- MaxCut (task 8)

struct Edge {
    int a, b;
};
struct Graph {
    int vertices;
    std::vector<Edge> edges;
};

[[nodiscard]] Graph ring(int vertices);  // each vertex has an edge to the next one, and the last vertex has one to the first
// A random graph without loops and double edges in which each vertex has `degree` neighbours. vertices * degree is even.
[[nodiscard]] Graph random_graph(int vertices, int degree, std::uint64_t seed);

// The number of edges between the two sides. The vertex v is on the side that the bit v of `sides` says.
[[nodiscard]] int cut(const Graph& graph, std::uint64_t sides);

// QAOA with one layer for each pair of a gamma and a beta. The circuit begins with the state whose first amplitude is 1.
[[nodiscard]] Circuit qaoa_circuit(const Graph& graph, std::span<const double> gammas, std::span<const double> betas);

// Looks for angles with a large expected cut. `expected` gets the gammas and the betas and returns the expected cut. The function changes one
// angle after the other by a small step, as long as this helps, and then it makes the step smaller.
struct Angles {
    std::vector<double> gammas, betas;
    double expected;
    int calls;  // of the function `expected`
};
[[nodiscard]] Angles best_angles(int layers, const std::function<double(std::span<const double>, std::span<const double>)>& expected);

}  // namespace w49
