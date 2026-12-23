// Task 6: the algorithm of Bellman and Ford with a frontier.
#include "task_helpers.hpp"

namespace w44 {

void shortest_paths(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist) {
    // TODO: the frontier has the nodes whose distance became smaller in the last round.
    (void)stream, (void)graph, (void)source, (void)dist;
}

}  // namespace w44
