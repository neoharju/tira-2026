// Task 3: one round of a breadth-first search with a frontier. The nodes have few neighbours.
#include "task_helpers.hpp"

namespace w44 {

std::uint32_t next_frontier(cuda::stream_ref stream, Graph graph, span<const std::uint32_t> frontier, std::uint32_t level,
                            span<std::uint32_t> dist, span<std::uint32_t> next) {
    // TODO: one thread for each node of the frontier. Several threads can find the same neighbour at the same time.
    (void)stream, (void)graph, (void)frontier, (void)level, (void)dist, (void)next;
    return 0;
}

}  // namespace w44
