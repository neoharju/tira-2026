// Task 5: a breadth-first search that changes its direction. The version that you get looks at all nodes in each round.
#include "task_helpers.hpp"

namespace w44 {

void bfs(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist) { baseline::bfs_all_nodes(stream, graph, source, dist); }

}  // namespace w44
