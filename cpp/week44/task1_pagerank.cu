// Task 1: one step of PageRank. In the simple version, the thread of the largest node needs much more time than all others.
#include "task_helpers.hpp"

namespace w44 {

void pagerank_step(cuda::stream_ref stream, Graph graph, span<const float> share, span<float> next) { baseline::pagerank_step(stream, graph, share, next); }

}  // namespace w44
