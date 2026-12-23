// Speed goals for week 44. Run them with the preset gpu: ./w44_bench [task]
// The graph and the results are in the memory of the GPU. The times have the launch of the kernels and the wait for their
// end, but not the copy of the graph. Most of the simple versions run on the host. All searches begin at random nodes.
#include <algorithm>
#include <random>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w44;

namespace {

using Numbers = std::vector<std::uint32_t>;

// 1,048,576 people with about 31 million edges, and 4,194,304 crossings with about 12 million edges.
HostGraph large_social_network() { return social_network(20, 16'777'216, 42); }
HostGraph large_road_network() { return road_network(2048, 2048, 42); }

// A random node that has neighbours. (In the social network, some people have no friends.)
std::uint32_t random_source(const HostGraph& graph, std::uint64_t seed) {
    std::mt19937_64 rng(seed);
    for (;;) {
        const auto v = static_cast<std::uint32_t>(rng() % graph.nodes());
        if (graph.first[v + 1] - graph.first[v] >= 2) return v;
    }
}

bool bench_pagerank() {
    cuda::stream stream{tira::gpu()};
    const HostGraph graph = large_social_network();
    const GpuGraph on_gpu(stream, graph);
    std::vector<float> values(graph.nodes());
    auto share = tira::gpu_buffer<float>(stream, graph.nodes()), want = tira::gpu_buffer<float>(stream, graph.nodes()), got = tira::gpu_buffer<float>(stream, graph.nodes());
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (float& x : values) x = static_cast<float>(1 + rng() % 1000) / static_cast<float>(500 * graph.nodes());
            cuda::copy_bytes(stream, values, share);
            stream.sync();
        },
        [&] { baseline::pagerank_step(stream, on_gpu.view(), share, want), stream.sync(); }, [&] { pagerank_step(stream, on_gpu.view(), share, got), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, want), b = tira::to_host(stream, got);
            return std::ranges::equal(a, b, [](float x, float y) { return std::abs(x - y) <= 1e-3f * x; });
        },
        9, 441);
    return tira::report("task1 pagerank_step", t, 1.5);  // provisional
}

// A search on the GPU against a search on the host.
template <class Baseline, class Yours>
bool bench_search(const char* name, const HostGraph& graph, Baseline baseline, Yours yours, int rounds, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    const GpuGraph on_gpu(stream, graph);
    Numbers want(graph.nodes());
    auto got = tira::gpu_buffer<std::uint32_t>(stream, graph.nodes());
    std::uint32_t source = 0;
    auto t = tira::compare_fresh([&](std::uint64_t seed) { source = random_source(graph, seed); }, [&] { baseline(graph, source, want); },
                                 [&] { yours(stream, on_gpu.view(), source, got), stream.sync(); }, [&] { return tira::to_host(stream, got) == want; }, rounds, salt);
    return tira::report(name, t, goal);
}

bool bench_all_nodes() {
    return bench_search("task2 bfs_all_nodes (GPU / one core), social network", large_social_network(), baseline::bfs, bfs_all_nodes, 7, 442, 1.7);  // provisional
}

// All rounds of a search, with one of the functions for a single round.
template <class Round>
void search_by_rounds(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist, Round next_round) {
    auto a = tira::gpu_buffer<std::uint32_t>(stream, graph.nodes()), b = tira::gpu_buffer<std::uint32_t>(stream, graph.nodes());
    span<std::uint32_t> frontier = a, next = b;
    cuda::fill_bytes(stream, dist, 0xff);
    cuda::fill_bytes(stream, dist.subspan(source, 1), 0);
    cuda::copy_bytes(stream, span<const std::uint32_t>(&source, 1), frontier.first(1));
    stream.sync();
    std::uint32_t many = 1;
    for (std::uint32_t level = 0; many != 0; ++level) {
        many = next_round(stream, graph, frontier.first(many), level, dist, next);
        std::swap(frontier, next);
    }
}

template <class Baseline, class Yours>
bool bench_rounds(const char* name, const HostGraph& graph, Baseline baseline, Yours yours, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    const GpuGraph on_gpu(stream, graph);
    auto want = tira::gpu_buffer<std::uint32_t>(stream, graph.nodes()), got = tira::gpu_buffer<std::uint32_t>(stream, graph.nodes());
    std::uint32_t source = 0;
    auto t = tira::compare_fresh([&](std::uint64_t seed) { source = random_source(graph, seed); }, [&] { baseline(stream, on_gpu.view(), source, want), stream.sync(); },
                                 [&] { search_by_rounds(stream, on_gpu.view(), source, got, yours), stream.sync(); },
                                 [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 7, salt);
    return tira::report(name, t, goal);
}

bool bench_frontier() {
    return bench_rounds("task3 next_frontier (frontier / all nodes), road network", large_road_network(), baseline::bfs_all_nodes, next_frontier, 443, 5.0);  // provisional
}

bool bench_edges() {
    const auto by_nodes = [](cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist) { search_by_rounds(stream, graph, source, dist, baseline::next_frontier); };
    return bench_rounds("task4 next_frontier_by_edges, social network", large_social_network(), by_nodes, next_frontier_by_edges, 444, 4.0);  // provisional
}

bool bench_bfs() {
    return bench_search("task5 bfs (GPU / all cores), social network", large_social_network(), baseline::bfs_all_cores, bfs, 15, 445, 2.5);  // provisional
}

bool bench_shortest_paths() {
    return bench_search("task6 shortest_paths (GPU / one core), social network", large_social_network(), baseline::dijkstra, shortest_paths, 5, 446, 15.0);  // provisional
}

bool bench_near_far() {
    const auto near_far = [](cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist) { shortest_paths_near_far(stream, graph, source, 20'000, dist); };
    return bench_search("task7 shortest_paths_near_far (GPU / one core), road network", large_road_network(), baseline::dijkstra, near_far, 5, 447, 8.0);  // provisional
}

bool bench_components(const char* name, const HostGraph& graph, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    const GpuGraph on_gpu(stream, graph);
    Numbers want(graph.nodes());
    auto got = tira::gpu_buffer<std::uint32_t>(stream, graph.nodes());
    auto t = tira::compare_fresh([&](std::uint64_t) {}, [&] { baseline::components(graph, want); }, [&] { components(stream, on_gpu.view(), got), stream.sync(); },
                                 [&] { return tira::to_host(stream, got) == want; }, 7, salt);
    return tira::report(name, t, goal);
}

bool bench_both_components() {
    const bool social = bench_components("task8 components (GPU / one core), social network", large_social_network(), 448, 40.0);  // provisional
    const bool roads = bench_components("task8 components (GPU / one core), road network", large_road_network(), 449, 10.0);        // provisional
    return social && roads;
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_pagerank},
                             {"task2", bench_all_nodes},
                             {"task3", bench_frontier},
                             {"task4", bench_edges},
                             {"task5", bench_bfs},
                             {"task6", bench_shortest_paths},
                             {"task7", bench_near_far},
                             {"task8", bench_both_components}}}
        .run(argc, argv);
}
