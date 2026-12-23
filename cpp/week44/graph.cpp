// Week 44: the generated networks (you don't need to change this file).
#include "graph.hpp"

#include <algorithm>
#include <cmath>
#include <cuda/algorithm>
#include <numeric>
#include <random>
#include <span>

namespace w44 {

namespace {

// A fast generator that every edge can start for itself (SplitMix64).
struct Random {
    std::uint64_t state;
    std::uint64_t operator()() {
        state += 0x9e3779b97f4a7c15;
        std::uint64_t x = state;
        x = (x ^ x >> 30) * 0xbf58476d1ce4e5b9;
        x = (x ^ x >> 27) * 0x94d049bb133111eb;
        return x ^ x >> 31;
    }
};

}  // namespace

GpuGraph::GpuGraph(cuda::stream_ref stream, const HostGraph& graph)
    : first(cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), graph.first)),
      target(cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), graph.target)),
      weight(cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), graph.weight)) {
    stream.sync();
}

HostGraph make_graph(std::uint32_t nodes, std::vector<Edge> edges) {
    std::erase_if(edges, [](const Edge& e) { return e.a == e.b; });
    // A counting sort by the first node, as in week 18. Then each node sorts its own list.
    std::vector<std::size_t> begin(nodes + std::size_t{1});
    for (const Edge& e : edges) ++begin[e.a + std::size_t{1}], ++begin[e.b + std::size_t{1}];
    std::partial_sum(begin.begin(), begin.end(), begin.begin());
    struct Neighbour {
        std::uint32_t node, weight;
    };
    std::vector<Neighbour> all(2 * edges.size());
    std::vector<std::size_t> next(begin.begin(), begin.end() - 1);
    for (const Edge& e : edges) all[next[e.a]++] = {e.b, e.weight}, all[next[e.b]++] = {e.a, e.weight};
    std::vector<std::uint32_t> degree(nodes);
#pragma omp parallel for schedule(dynamic, 1024)
    for (std::uint32_t v = 0; v < nodes; ++v) {
        const std::span list(all.data() + begin[v], begin[v + std::size_t{1}] - begin[v]);
        std::ranges::sort(list, [](Neighbour x, Neighbour y) { return x.node != y.node ? x.node < y.node : x.weight < y.weight; });
        degree[v] = static_cast<std::uint32_t>(list.size() - std::ranges::unique(list, {}, &Neighbour::node).size());
    }
    HostGraph graph;
    graph.first.resize(nodes + std::size_t{1});
    std::partial_sum(degree.begin(), degree.end(), graph.first.begin() + 1);
    graph.target.resize(graph.first.back()), graph.weight.resize(graph.first.back());
#pragma omp parallel for schedule(dynamic, 1024)
    for (std::uint32_t v = 0; v < nodes; ++v)
        for (std::uint32_t i = 0; i < degree[v]; ++i) graph.target[graph.first[v] + i] = all[begin[v] + i].node, graph.weight[graph.first[v] + i] = all[begin[v] + i].weight;
    return graph;
}

HostGraph social_network(int scale, std::uint32_t edges, std::uint64_t seed) {
    // The people get random numbers. Without this, the ones with many friends would have small numbers.
    std::vector<std::uint32_t> name(std::size_t{1} << scale);
    std::iota(name.begin(), name.end(), 0u);
    std::ranges::shuffle(name, std::mt19937_64(seed));
    std::vector<Edge> list(edges);
#pragma omp parallel for schedule(static)
    for (std::uint32_t e = 0; e < edges; ++e) {
        Random random{seed * 0xbf58476d1ce4e5b9 ^ (e + std::uint64_t{1}) * 0x94d049bb133111eb};
        std::uint32_t a = 0, b = 0;
        for (int i = 0; i < scale; ++i) {
            const std::uint64_t percent = (random() >> 32) * 100 >> 32;
            const std::uint32_t quarter = percent < 57 ? 0 : percent < 76 ? 1 : percent < 95 ? 2 : 3;
            a = 2 * a + quarter / 2, b = 2 * b + quarter % 2;
        }
        list[e] = {name[a], name[b], static_cast<std::uint32_t>(1 + random() % 100)};
    }
    return make_graph(static_cast<std::uint32_t>(name.size()), std::move(list));
}

HostGraph road_network(std::uint32_t width, std::uint32_t height, std::uint64_t seed) {
    Random random{seed};
    const auto uniform = [&](double low, double high) { return low + (high - low) * 0x1p-64 * static_cast<double>(random()); };
    struct Point {
        double x, y;
    };
    std::vector<Point> points(std::size_t{width} * height);
    for (std::size_t v = 0; v < points.size(); ++v)
        points[v] = {100.0 * static_cast<double>(v % width) + uniform(-30, 30), 100.0 * static_cast<double>(v / width) + uniform(-30, 30)};
    std::vector<Edge> list;
    list.reserve(points.size() / 2 * 3);
    const auto link = [&](std::uint32_t a, std::uint32_t b) {  // the time for this road, with a random speed
        const double length = std::hypot(points[a].x - points[b].x, points[a].y - points[b].y);
        list.push_back({a, b, static_cast<std::uint32_t>(std::lround(length * uniform(1, 3)))});
    };
    for (std::uint32_t v = 0; v < points.size(); ++v) {
        if (v % width + 1 < width) link(v, v + 1);
        if (v / width + 1 < height && uniform(0, 1) < 0.4) link(v, v + width);
    }
    return make_graph(static_cast<std::uint32_t>(points.size()), std::move(list));
}

}  // namespace w44
