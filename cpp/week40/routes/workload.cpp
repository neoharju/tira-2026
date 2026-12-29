// The questions for the route planner, the check of its answers, and its goal.
#include <algorithm>
#include <atomic>
#include <format>
#include <thread>

#include "load.hpp"
#include "routes.hpp"
#include "system.hpp"

namespace w40 {

using w19::Dist, w19::INF, w19::Node;

w19::RoadMap make_country(Node width, Node height, std::uint64_t seed) {
    Random random(seed);
    // How many times faster than a street is the road in this row or column?
    const auto speed = [](Node line) { return line % 64 == 0 ? 4.0 : line % 8 == 0 ? 2.0 : 1.0; };
    std::vector<w19::Edge> edges;
    const auto road = [&](Node a, Node b, double fast) {
        const auto time = static_cast<std::uint32_t>(120 / fast * (0.8 + 0.4 * random.unit()));
        edges.push_back({a, b, time});
        edges.push_back({b, a, time});
    };
    w19::RoadMap map;
    for (Node v = 0; v < width * height; ++v) {
        const Node x = v % width, y = v / width;
        map.points.push_back({100.0 * x, 100.0 * y});
        if (x + 1 < width) road(v, v + 1, speed(y));
        if (y + 1 < height && (speed(x) > 1 || random.unit() < 0.4)) road(v, v + width, speed(x));
    }
    map.graph = w19::build_csr(width * height, edges);
    map.reverse = w19::reverse(map.graph);
    return map;
}

void ask_routes(std::span<RouteRequest> requests, Node nodes, std::uint64_t seed) {
    Random random(seed);
    for (RouteRequest& r : requests) r.question = {static_cast<Node>(random.below(nodes)), static_cast<Node>(random.below(nodes))};
}

namespace {

// Dijkstra's algorithm of week 18 in its simplest form. It is slow, and it uses no code of the service.
Dist shortest(const w19::Graph& g, Node source, Node target) {
    std::vector<Dist> dist(g.nodes(), INF);
    w19::StdHeap heap;
    dist[source] = 0;
    heap.push(w19::make_key(0, source));
    while (!heap.empty()) {
        const std::uint64_t key = heap.pop();
        const Node u = w19::key_node(key);
        if (u == target) return w19::key_dist(key);
        if (w19::key_dist(key) != dist[u]) continue;
        for (std::uint32_t e = g.offset[u]; e < g.offset[u + 1]; ++e) {
            const Dist d = dist[u] + g.weight[e];
            if (d < dist[g.target[e]]) heap.push(w19::make_key(dist[g.target[e]] = d, g.target[e]));
        }
    }
    return INF;
}

std::string walk(const RouteRequest& r, const w19::Graph& g) {
    const auto [source, target] = r.question;
    const std::vector<Node>& path = r.answer.path;
    if (path.empty() || path.front() != source || path.back() != target) return std::format("the path does not go from {} to {}", source, target);
    std::uint64_t length = 0;
    for (std::size_t i = 1; i < path.size(); ++i) {
        std::uint32_t best = INF;  // two roads can connect the same crossings
        if (path[i - 1] < g.nodes())
            for (std::uint32_t e = g.offset[path[i - 1]]; e < g.offset[path[i - 1] + 1]; ++e)
                if (g.target[e] == path[i]) best = std::min(best, g.weight[e]);
        if (best == INF) return std::format("the path from {} to {} uses a road that does not exist", source, target);
        length += best;
    }
    if (length != r.answer.distance) return std::format("the path from {} to {} has the length {}, not {}", source, target, length, r.answer.distance);
    return {};
}

}  // namespace

std::string check_routes(std::span<const RouteRequest> requests, const w19::RoadMap& map, std::size_t sample) {
    for (const RouteRequest& r : requests) {
        if (r.status() != Status::answered) continue;
        if (std::string wrong = walk(r, map.graph); !wrong.empty()) return wrong;
    }

    const std::size_t step = std::max<std::size_t>(1, requests.size() / std::max<std::size_t>(sample, 1));
    std::atomic<std::size_t> next{0}, bad{requests.size()};
    {
        std::vector<std::jthread> threads;
        for (unsigned t = 0; t < std::max(1u, std::thread::hardware_concurrency()); ++t)
            threads.emplace_back([&] {
                for (std::size_t i = next.fetch_add(step);
                     i < requests.size() && bad.load(std::memory_order_relaxed) == requests.size();
                     i = next.fetch_add(step)) {
                    const RouteRequest& r = requests[i];
                    if (r.status() == Status::answered && shortest(map.graph, r.question.source, r.question.target) != r.answer.distance)
                        bad.store(i, std::memory_order_relaxed);
                }
            });
    }
    if (bad == requests.size()) return {};
    const RouteRequest& r = requests[bad];
    return std::format("there is a shorter path from {} to {}", r.question.source, r.question.target);
}

namespace {

class RoutesWorkload {
public:
    using Service = RouteService;

    std::unique_ptr<Service> start(const Options& options) {
        RouteOptions o;
        o.threads = options.threads;
        return make_routes(map_, o);
    }
    void ask(std::span<RouteRequest> requests, std::span<const std::uint64_t>, std::uint64_t seed) { ask_routes(requests, map_.graph.nodes(), seed); }
    std::string check(std::span<const RouteRequest> requests) const { return check_routes(requests, map_, 500); }

private:
    w19::RoadMap map_ = make_country(514, 514, 42);
};

}  // namespace

void add_routes(std::vector<System>& systems) {
    systems.push_back({.name = "routes",
                       .what = "the route planner of weeks 18 to 20: the fastest ways between random crossings of a country with 264,196 of them",
                       .goal = {.rate = 15'000, .p99_ms = 5},  // provisional
                       .load = [] { return std::make_unique<BenchOf<RoutesWorkload>>(); }});
}

}  // namespace w40
