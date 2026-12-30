// Speed goals for week 44. Run them with the preset gpu: ./w44_bench [task]
// The graph and the results are in the memory of the GPU. The times have the launch of the kernels and the wait for their
// end, but not the copy of the graph. Most of the simple versions run on the host. All searches begin at random nodes.
#include <algorithm>
#include <cmath>
#include <optional>
#include <random>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w44;

namespace {

using Numbers = std::vector<std::uint32_t>;

template <class F, class B, class Y, class C>
tira::Timing compare_gpu_fresh(cuda::stream_ref stream, F&& fresh, B&& baseline, Y&& yours, C&& check, int rounds, std::uint64_t salt) {
    const auto l2 = static_cast<std::size_t>(stream.device().attribute(cuda::device_attributes::l2_cache_size));
    const std::size_t flush_bytes = std::max<std::size_t>(std::size_t{2} * l2, std::size_t{1} << 20);
    auto flush_buf = tira::gpu_buffer<std::uint8_t>(stream, flush_bytes);
    const auto flush_l2 = [&] {
        cuda::fill_bytes(stream, flush_buf, std::uint8_t{0});
        stream.sync();
    };
    std::vector<double> tb, ty;
    tira::Timing t;
    for (int r = -2; r < rounds; ++r) {
        fresh(tira::round_seed(salt, r));
        double b = 0, y = 0;
        if (r % 2 == 0) {
            flush_l2();
            b = tira::seconds(baseline);
            flush_l2();
            y = tira::seconds(yours);
        } else {
            flush_l2();
            y = tira::seconds(yours);
            flush_l2();
            b = tira::seconds(baseline);
        }
        if (!check()) {
            t.ok = false;
            return t;
        }
        if (r >= 0) tb.push_back(b), ty.push_back(y);
    }
    const auto percentile = [](std::vector<double> v, double p) {
        std::ranges::sort(v);
        const double at = p * static_cast<double>(v.size() - 1);
        const auto lo = static_cast<std::size_t>(at);
        const std::size_t hi = std::min(lo + 1, v.size() - 1);
        return v[lo] + (v[hi] - v[lo]) * (at - static_cast<double>(lo));
    };
    std::vector<double> ratios;
    ratios.reserve(tb.size());
    for (std::size_t i = 0; i < tb.size(); ++i) ratios.push_back(ty[i] > 0.0 ? tb[i] / ty[i] : 0.0);
    t.baseline = percentile(tb, 0.5);
    t.yours = percentile(ty, 0.5);
    t.ratio = percentile(ratios, 0.5);
    t.spread = t.ratio > 0.0 ? (percentile(ratios, 0.75) - percentile(ratios, 0.25)) / t.ratio : 0.0;
    t.fresh = true;
    return t;
}

// 1,048,576 people with about 31 million edges, and 4,194,304 crossings with about 12 million edges.
HostGraph large_social_network(std::uint64_t seed = 42) { return social_network(20, 16'777'216, seed); }
HostGraph large_road_network(std::uint64_t seed = 42) { return road_network(2048, 2048, seed); }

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
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (float& x : values) x = static_cast<float>(1 + rng() % 1000) / static_cast<float>(500 * graph.nodes());
            cuda::copy_bytes(stream, values, share);
            cuda::fill_bytes(stream, got, 0xff);
            stream.sync();
        },
        [&] { baseline::pagerank_step(stream, on_gpu.view(), share, want), stream.sync(); }, [&] { pagerank_step(stream, on_gpu.view(), share, got), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, want), b = tira::to_host(stream, got);
            return std::ranges::equal(a, b, [](float x, float y) { return std::isfinite(y) && std::abs(x - y) <= 1e-3f * x; });
        },
        10, 441);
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
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            source = random_source(graph, seed);
            cuda::fill_bytes(stream, got, 0x77);
            stream.sync();
        },
        [&] { baseline(graph, source, want); }, [&] { yours(stream, on_gpu.view(), source, got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == want; }, rounds, salt);
    return tira::report(name, t, goal);
}

bool bench_all_nodes() {
    return bench_search("task2 bfs_all_nodes (GPU / one core), social network", large_social_network(), baseline::bfs, bfs_all_nodes, 8, 442, 1.7);  // provisional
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
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            source = random_source(graph, seed);
            cuda::fill_bytes(stream, got, 0x77);
            stream.sync();
        },
        [&] { baseline(stream, on_gpu.view(), source, want), stream.sync(); },
        [&] { search_by_rounds(stream, on_gpu.view(), source, got, yours), stream.sync(); },
        [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 8, salt);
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
    return bench_search("task5 bfs (GPU / all cores), social network", large_social_network(), baseline::bfs_all_cores, bfs, 16, 445, 2.5);  // provisional
}

bool bench_shortest_paths() {
    return bench_search("task6 shortest_paths (GPU / one core), social network", large_social_network(), baseline::dijkstra, shortest_paths, 6, 446, 15.0);  // provisional
}

bool bench_near_far() {
    const auto near_far = [](cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist) { shortest_paths_near_far(stream, graph, source, 20'000, dist); };
    return bench_search("task7 shortest_paths_near_far (GPU / one core), road network", large_road_network(), baseline::dijkstra, near_far, 6, 447, 8.0);  // provisional
}

template <class MakeGraph>
bool bench_components(const char* name, MakeGraph make, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    HostGraph graph;
    std::optional<GpuGraph> on_gpu;
    Numbers want;
    auto got = tira::gpu_buffer<std::uint32_t>(stream, 0);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            on_gpu.reset();
            graph = make(seed);
            on_gpu.emplace(stream, graph);
            want.assign(graph.nodes(), 0x77777777u);
            if (got.size() != graph.nodes()) got = tira::gpu_buffer<std::uint32_t>(stream, graph.nodes());
            cuda::fill_bytes(stream, got, 0x77);
            stream.sync();
        },
        [&] { baseline::components(graph, want); }, [&] { components(stream, on_gpu->view(), got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == want; }, 6, salt);
    return tira::report(name, t, goal);
}

bool bench_both_components() {
    const bool social = bench_components("task8 components (GPU / one core), social network", large_social_network, 448, 40.0);  // provisional
    const bool roads = bench_components("task8 components (GPU / one core), road network", large_road_network, 449, 10.0);        // provisional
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
