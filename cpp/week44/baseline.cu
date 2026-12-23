// The simple versions that run on the GPU.
#include <cub/device/device_select.cuh>
#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/buffer>
#include <cuda/iterator>
#include <cuda/launch>
#include <stdexcept>

#include "tasks.hpp"

namespace w44::baseline {

namespace {

constexpr auto relaxed = cuda::std::memory_order_relaxed;
using Atomic = cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>;

void check(cudaError_t error) {
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

// The number of the node that belongs to this thread.
__device__ std::uint32_t my_node() { return static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::grid)); }

__global__ void ranks_kernel(Graph graph, span<const float> share, span<float> next) {
    const std::uint32_t v = my_node();
    if (v >= graph.nodes()) return;
    float sum = 0;
    for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) sum += share[graph.target[e]];
    next[v] = 0.15f / static_cast<float>(graph.nodes()) + 0.85f * sum;
}

// Runs a kernel again and again until no thread has written a 1 to `changed`. start(round, changed) starts the kernel.
template <class Start>
void repeat(cuda::stream_ref stream, Start start) {
    auto changed = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), 1, cuda::no_init);
    auto on_host = cuda::make_pinned_buffer<std::uint32_t>(stream, 1, 1u);
    stream.sync();
    for (std::uint32_t round = 0; on_host.data()[0] != 0; ++round) {
        cuda::fill_bytes(stream, changed, 0);
        start(round, span<std::uint32_t>(changed));
        cuda::copy_bytes(stream, changed, on_host);
        stream.sync();
    }
}

// The nodes with the distance `level` write level + 1 to their neighbours without a distance.
__device__ bool push(Graph graph, std::uint32_t v, std::uint32_t level, span<std::uint32_t> dist) {
    bool found = false;
    for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) {
        const Atomic neighbour{dist[graph.target[e]]};
        if (neighbour.load(relaxed) != unreached) continue;
        neighbour.store(level + 1, relaxed);
        found = true;
    }
    return found;
}

__global__ void push_all_kernel(Graph graph, std::uint32_t level, span<std::uint32_t> dist, span<std::uint32_t> changed) {
    const std::uint32_t v = my_node();
    if (v < graph.nodes() && Atomic{dist[v]}.load(relaxed) == level && push(graph, v, level, dist)) Atomic{changed[0]}.store(1, relaxed);
}

__global__ void push_frontier_kernel(Graph graph, span<const std::uint32_t> frontier, std::uint32_t level, span<std::uint32_t> dist) {
    const std::uint32_t i = my_node();
    if (i < frontier.size()) push(graph, frontier[i], level, dist);
}

struct HasDistance {
    const std::uint32_t* dist;
    std::uint32_t distance;
    __device__ bool operator()(std::uint32_t v) const { return dist[v] == distance; }
};

__global__ void own_number_kernel(span<std::uint32_t> values) {
    if (my_node() < values.size()) values[my_node()] = my_node();
}

// Each node takes the smallest number that it sees at itself and at its neighbours.
__global__ void smallest_kernel(Graph graph, span<std::uint32_t> component, span<std::uint32_t> changed) {
    const std::uint32_t v = my_node();
    if (v >= graph.nodes()) return;
    const std::uint32_t old = Atomic{component[v]}.load(relaxed);
    std::uint32_t smallest = old;
    for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) smallest = cuda::std::min(smallest, Atomic{component[graph.target[e]]}.load(relaxed));
    if (smallest == old) return;
    Atomic{component[v]}.store(smallest, relaxed);
    Atomic{changed[0]}.store(1, relaxed);
}

}  // namespace

void pagerank_step(cuda::stream_ref stream, Graph graph, span<const float> share, span<float> next) {
    cuda::launch(stream, cuda::distribute<256>(graph.nodes()), ranks_kernel, graph, share, next);
}

void bfs_all_nodes(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist) {
    cuda::fill_bytes(stream, dist, 0xff);  // unreached
    cuda::fill_bytes(stream, dist.subspan(source, 1), 0);
    repeat(stream, [&](std::uint32_t level, span<std::uint32_t> changed) {
        cuda::launch(stream, cuda::distribute<256>(graph.nodes()), push_all_kernel, graph, level, dist, changed);
    });
}

std::uint32_t next_frontier(cuda::stream_ref stream, Graph graph, span<const std::uint32_t> frontier, std::uint32_t level,
                            span<std::uint32_t> dist, span<std::uint32_t> next) {
    if (frontier.empty()) return 0;
    cuda::launch(stream, cuda::distribute<256>(frontier.size()), push_frontier_kernel, graph, frontier, level, dist);
    auto size = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), 1, cuda::no_init);
    check(cub::DeviceSelect::If(cuda::counting_iterator<std::uint32_t>{0}, next.data(), size.data(), graph.nodes(), HasDistance{dist.data(), level + 1}, stream.get()));
    std::vector<std::uint32_t> on_host(1);
    cuda::copy_bytes(stream, size, on_host);
    stream.sync();
    return on_host[0];
}

void components(cuda::stream_ref stream, Graph graph, span<std::uint32_t> component) {
    cuda::launch(stream, cuda::distribute<256>(graph.nodes()), own_number_kernel, component);
    repeat(stream, [&](std::uint32_t, span<std::uint32_t> changed) {
        cuda::launch(stream, cuda::distribute<256>(graph.nodes()), smallest_kernel, graph, component, changed);
    });
}

}  // namespace w44::baseline
