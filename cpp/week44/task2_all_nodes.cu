// Task 2: a breadth-first search without a queue.
#include "task_helpers.hpp"

namespace w44 {

void bfs_all_nodes(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist) {
    // TODO: in each round, the nodes without a distance look for a neighbour that the last round has reached.
    (void)stream, (void)graph, (void)source, (void)dist;
}

}  // namespace w44
