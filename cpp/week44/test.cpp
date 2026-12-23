// Tests for week 44. Run one task: ./w44_test --test-case="task1*"
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <numeric>
#include <random>
#include <string>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w44;

namespace {

using Rng = std::mt19937_64;
using Numbers = std::vector<std::uint32_t>;

struct Example {
    std::string name;
    HostGraph graph;
};

// The same graph, but the nodes have their numbers in a random order.
HostGraph shuffled(std::uint32_t nodes, std::vector<Edge> edges, Rng& rng) {
    Numbers number(nodes);
    std::iota(number.begin(), number.end(), 0u);
    std::ranges::shuffle(number, rng);
    for (Edge& e : edges) e.a = number[e.a], e.b = number[e.b];
    return make_graph(nodes, std::move(edges));
}

std::vector<Example> examples(Rng& rng) {
    const auto weight = [&] { return static_cast<std::uint32_t>(1 + rng() % 100); };
    std::vector<Example> all;
    all.push_back({"one node", make_graph(1, {})});
    all.push_back({"two nodes", make_graph(2, {{1, 0, 5}})});
    all.push_back({"nodes without edges", make_graph(300, {})});
    std::vector<Edge> edges;
    for (std::uint32_t v = 1; v < 300; ++v) edges.push_back({v - 1, v, weight()});
    all.push_back({"a path", shuffled(300, edges, rng)});
    edges.clear();
    for (std::uint32_t v = 1; v < 3000; ++v) edges.push_back({0, v, weight()});
    all.push_back({"a star", shuffled(3010, edges, rng)});
    edges.clear();
    for (std::uint32_t v = 0; v < 200; ++v)
        for (std::uint32_t w = 200; w < 450; ++w) edges.push_back({v, w, weight()});
    all.push_back({"two groups with all edges between them", shuffled(450, edges, rng)});
    edges.clear();
    for (std::uint32_t v = 20; v < 5000; ++v) edges.push_back({v % 20, v, weight()}), edges.push_back({(v * v) % 20, v, weight()});  // 20 large nodes
    all.push_back({"nodes with 1, 2 and 500 neighbours", shuffled(5000, edges, rng)});
    edges.clear();
    for (int i = 0; i < 1500; ++i) edges.push_back({static_cast<std::uint32_t>(rng() % 2000), static_cast<std::uint32_t>(rng() % 2000), weight()});
    all.push_back({"many components", make_graph(2000, edges)});
    all.push_back({"a small social network", social_network(12, 40'000, 1)});
    all.push_back({"a small road network", road_network(70, 50, 2)});
    if (!tira::checked) {
        all.push_back({"a social network", social_network(17, 2'000'000, 3)});
        all.push_back({"a road network", road_network(600, 500, 4)});
    }
    return all;
}

// Three nodes from which the searches begin: a random one, the one with the most neighbours, and the last one.
Numbers sources(const HostGraph& graph, Rng& rng) {
    std::uint32_t largest = 0;
    for (std::uint32_t v = 0; v < graph.nodes(); ++v)
        if (graph.first[v + 1] - graph.first[v] > graph.first[largest + 1] - graph.first[largest]) largest = v;
    return {static_cast<std::uint32_t>(rng() % graph.nodes()), largest, graph.nodes() - 1};
}

template <class Round>
void check_frontier(cuda::stream& stream, Round next_round) {
    Rng rng(3);
    for (const auto& [name, graph] : examples(rng)) {
        CAPTURE(name);
        const GpuGraph on_gpu(stream, graph);
        const std::uint32_t n = graph.nodes();

        // A whole search, round by round.
        const std::uint32_t source = sources(graph, rng)[1];
        Numbers expected(n);
        baseline::bfs(graph, source, expected);
        std::vector<Numbers> levels;
        for (std::uint32_t v = 0; v < n; ++v) {
            if (expected[v] == unreached) continue;
            if (levels.size() <= expected[v]) levels.resize(expected[v] + std::size_t{1});
            levels[expected[v]].push_back(v);
        }
        levels.emplace_back();  // the last round finds nothing
        Numbers start(n, unreached);
        start[source] = 0;
        auto dist = tira::to_gpu(stream, start), frontier = tira::to_gpu(stream, Numbers{source});
        bool right = true;
        for (std::uint32_t level = 0; level + 1 < levels.size() && right; ++level) {
            CAPTURE(level);
            auto next = tira::to_gpu(stream, Numbers(n, 7));
            const std::uint32_t many = next_round(stream, on_gpu.view(), frontier, level, dist, next);
            CHECK(many == levels[level + 1].size());
            Numbers got = tira::to_host(stream, next);
            got.resize(std::min(many, n));
            Numbers sorted = got;
            std::ranges::sort(sorted);
            right = sorted == levels[level + 1];  // each node once, and no others
            CHECK(right);
            frontier = tira::to_gpu(stream, got);
        }
        CHECK((tira::to_host(stream, dist) == expected));

        // One round from many nodes, in a graph where some of the others have a smaller or a larger distance already.
        Numbers before(n), now;
        for (std::uint32_t v = 0; v < n; ++v) {
            const std::uint64_t kind = rng() % 8;
            before[v] = kind < 2 ? 7 : kind == 2 ? 3 : kind == 3 ? 9 : unreached;
            if (before[v] == 7) now.push_back(v);
        }
        std::ranges::shuffle(now, rng);
        Numbers after = before, reached;
        for (const std::uint32_t v : now)
            for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) {
                const std::uint32_t w = graph.target[e];
                if (after[w] == unreached) after[w] = 8, reached.push_back(w);
            }
        dist = tira::to_gpu(stream, before);
        auto next = tira::to_gpu(stream, Numbers(n, 7));
        CHECK(next_round(stream, on_gpu.view(), tira::to_gpu(stream, now), 7, dist, next) == reached.size());
        Numbers got = tira::to_host(stream, next);
        got.resize(reached.size());
        std::ranges::sort(got), std::ranges::sort(reached);
        CHECK((got == reached));
        CHECK((tira::to_host(stream, dist) == after));
    }
}

// Compares a search with the simple one of the host, for all graphs and several sources.
template <class Search, class Expected>
void check_search(cuda::stream& stream, std::uint64_t seed, Search search, Expected expect) {
    Rng rng(seed);
    for (const auto& [name, graph] : examples(rng)) {
        CAPTURE(name);
        const GpuGraph on_gpu(stream, graph);
        for (const std::uint32_t source : sources(graph, rng)) {
            CAPTURE(source);
            Numbers expected(graph.nodes());
            expect(graph, source, expected);
            auto dist = tira::to_gpu(stream, Numbers(graph.nodes(), 7));
            search(stream, on_gpu.view(), source, dist);
            CHECK((tira::to_host(stream, dist) == expected));
        }
    }
}

}  // namespace

TEST_CASE("task1 pagerank_step") {
    cuda::stream stream{tira::gpu()};
    Rng rng(1);
    for (const auto& [name, graph] : examples(rng)) {
        CAPTURE(name);
        const std::uint32_t n = graph.nodes();
        std::vector<float> share(n);
        for (float& x : share) x = static_cast<float>(1 + rng() % 1000) / static_cast<float>(500 * n);
        auto next = tira::to_gpu(stream, std::vector<float>(n, 7.0f));
        const GpuGraph on_gpu(stream, graph);
        pagerank_step(stream, on_gpu.view(), tira::to_gpu(stream, share), next);
        const auto got = tira::to_host(stream, next);
        std::size_t wrong = 0;
        for (std::uint32_t v = 0; v < n; ++v) {
            double sum = 0;
            for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) sum += share[graph.target[e]];
            const double expected = 0.15 / n + 0.85 * sum;
            wrong += !(std::abs(got[v] - expected) <= 1e-3 * expected);
        }
        CHECK(wrong == 0);
    }
}

TEST_CASE("task2 bfs_all_nodes") {
    cuda::stream stream{tira::gpu()};
    check_search(stream, 2, bfs_all_nodes, baseline::bfs);
}

TEST_CASE("task3 next_frontier") {
    cuda::stream stream{tira::gpu()};
    check_frontier(stream, next_frontier);
}

TEST_CASE("task4 next_frontier_by_edges") {
    cuda::stream stream{tira::gpu()};
    check_frontier(stream, next_frontier_by_edges);
}

TEST_CASE("task5 bfs") {
    cuda::stream stream{tira::gpu()};
    check_search(stream, 5, bfs, baseline::bfs);
}

TEST_CASE("task6 shortest_paths") {
    cuda::stream stream{tira::gpu()};
    check_search(stream, 6, shortest_paths, baseline::dijkstra);
}

TEST_CASE("task7 shortest_paths_near_far") {
    cuda::stream stream{tira::gpu()};
    const Numbers deltas = tira::checked ? Numbers{1000, 20'000} : Numbers{1, 30, 1000, 20'000, 4'000'000'000};
    for (const std::uint32_t delta : deltas) {
        CAPTURE(delta);
        check_search(
            stream, 7,
            [&](cuda::stream_ref s, Graph graph, std::uint32_t source, span<std::uint32_t> dist) { shortest_paths_near_far(s, graph, source, delta, dist); },
            baseline::dijkstra);
    }
}

TEST_CASE("task8 components") {
    cuda::stream stream{tira::gpu()};
    Rng rng(8);
    for (const auto& [name, graph] : examples(rng)) {
        CAPTURE(name);
        Numbers expected(graph.nodes());
        baseline::components(graph, expected);
        const GpuGraph on_gpu(stream, graph);
        for (int round = 0; round < 3; ++round) {  // the threads can come in a different order each time
            auto component = tira::to_gpu(stream, Numbers(graph.nodes(), 7));
            components(stream, on_gpu.view(), component);
            CHECK((tira::to_host(stream, component) == expected));
        }
    }
}
