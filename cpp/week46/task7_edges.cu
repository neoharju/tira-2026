// Task 7: a graph from the nearest neighbours. TODO: this one doesn't look for detours, and all edges have one direction.
#include "gpu.hpp"
#include "task_helpers.hpp"

namespace w46 {

namespace {

__global__ void first_edges_kernel(span<const std::uint32_t> near, span<std::uint32_t> graph) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i < graph.size()) graph[i] = near[i / degree * near_degree + i % degree];
}

}  // namespace

void make_graph(cuda::stream_ref stream, span<const std::uint32_t> near, span<std::uint32_t> graph) {
    if (graph.empty()) return;
    cuda::launch(stream, tira::distribute<256>(graph.size()), first_edges_kernel, near, graph);
}

}  // namespace w46
