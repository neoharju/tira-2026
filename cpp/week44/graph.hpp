// Week 44: graphs in the memory of the host and in the memory of the GPU, and two generated networks (you don't need to
// change this file).
#pragma once
#include <cstdint>
#include <cuda/buffer>
#include <cuda/std/span>
#include <cuda/stream>
#include <vector>

namespace w44 {

using cuda::std::span;

// The distance of a node that no path reaches.
inline constexpr std::uint32_t unreached = ~std::uint32_t{0};

// A graph in compressed sparse rows, as in week 18. The edges of node v have the numbers first[v] ... first[v + 1] - 1.
// The edge e goes to the node target[e], and it has the length weight[e] (at least 1). Each edge between two nodes is in the
// arrays twice, once for each direction, and we count both of them. The neighbours of a node are in the order of their
// numbers, and no neighbour comes twice.
struct HostGraph {
    std::vector<std::uint32_t> first;  // nodes() + 1 values, first[0] == 0
    std::vector<std::uint32_t> target, weight;
    [[nodiscard]] std::uint32_t nodes() const { return first.empty() ? 0 : static_cast<std::uint32_t>(first.size() - 1); }
    [[nodiscard]] std::uint32_t edges() const { return static_cast<std::uint32_t>(target.size()); }
};

// The same graph in the memory of the GPU. This struct is small, so a kernel gets a copy of it.
struct Graph {
    span<const std::uint32_t> first, target, weight;
    [[nodiscard]] __host__ __device__ std::uint32_t nodes() const { return first.empty() ? 0 : static_cast<std::uint32_t>(first.size() - 1); }
    [[nodiscard]] __host__ __device__ std::uint32_t edges() const { return static_cast<std::uint32_t>(target.size()); }
};

// The memory for a graph on the GPU.
struct GpuGraph {
    cuda::device_buffer<std::uint32_t> first, target, weight;
    GpuGraph(cuda::stream_ref stream, const HostGraph& graph);
    [[nodiscard]] Graph view() const { return {first, target, weight}; }
};

struct Edge {
    std::uint32_t a, b, weight;
};

// The graph with these edges, in both directions. Loops are left out. If there are several edges between two nodes, the
// shortest one stays.
[[nodiscard]] HostGraph make_graph(std::uint32_t nodes, std::vector<Edge> edges);

// A social network with 2^scale people. Each edge chooses one quarter of a table with all pairs of people, then one quarter
// of this quarter, and so on. The four quarters have the probabilities 57 %, 19 %, 19 % and 5 %, as in the benchmark
// Graph500. So a few people have very many friends, and many people have none. The weights are between 1 and 100.
[[nodiscard]] HostGraph social_network(int scale, std::uint32_t edges, std::uint64_t seed);

// A road network with width x height crossings, as in week 18. Each row is a road, and about 40 % of the links between the
// rows exist. The crossing in the column x of the row y has the number y * width + x.
[[nodiscard]] HostGraph road_network(std::uint32_t width, std::uint32_t height, std::uint64_t seed);

}  // namespace w44
