// Task 7: shortest paths with near and far nodes. The version that you get calls your task 6, which has no limit.
#include "task_helpers.hpp"

namespace w44 {

void shortest_paths_near_far(cuda::stream_ref stream, Graph graph, std::uint32_t source, std::uint32_t delta, span<std::uint32_t> dist) {
    (void)delta;
    shortest_paths(stream, graph, source, dist);
}

}  // namespace w44
