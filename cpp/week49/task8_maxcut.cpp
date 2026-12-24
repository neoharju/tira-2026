// Task 8: MaxCut with QAOA. The simple version has three gates for each edge and one for each vertex in every layer.
#include "task_helpers.hpp"

namespace w49 {

double qaoa(std::span<Amplitude> state, const Graph& graph, std::span<const double> gammas, std::span<const double> betas) {
    return baseline::qaoa(state, graph, gammas, betas);
}

}  // namespace w49
