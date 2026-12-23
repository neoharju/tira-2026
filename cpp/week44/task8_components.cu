// Task 8: the components of a graph. In the simple version, the smallest number moves by only one edge in each round.
#include "task_helpers.hpp"

namespace w44 {

void components(cuda::stream_ref stream, Graph graph, span<std::uint32_t> component) { baseline::components(stream, graph, component); }

}  // namespace w44
