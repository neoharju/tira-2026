// Task 4: one round of a breadth-first search, with one thread for each edge of the frontier. The simple version has one
// thread for each node.
#include "task_helpers.hpp"

namespace w44 {

std::uint32_t next_frontier_by_edges(cuda::stream_ref stream, Graph graph, span<const std::uint32_t> frontier, std::uint32_t level,
                                     span<std::uint32_t> dist, span<std::uint32_t> next) {
    return baseline::next_frontier(stream, graph, frontier, level, dist, next);
}

}  // namespace w44
