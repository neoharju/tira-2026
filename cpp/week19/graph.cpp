#include "graph.hpp"

#include <algorithm>
#include <array>
#include <charconv>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <limits>
#include <numbers>
#include <numeric>
#include <print>
#include <random>
#include <stdexcept>
#include <string_view>

namespace w19 {

Graph build_csr(Node nodes, std::span<const Edge> edges) {
    Graph g;
    g.offset.assign(std::size_t{nodes} + 1, 0);
    for (const Edge& e : edges) ++g.offset[e.from + 1];
    for (Node v = 0; v < nodes; ++v) g.offset[v + 1] += g.offset[v];
    std::vector<std::uint32_t> next(g.offset.begin(), g.offset.end() - 1);
    g.target.resize(edges.size());
    g.weight.resize(edges.size());
    for (const Edge& e : edges) {
        const std::uint32_t pos = next[e.from]++;
        g.target[pos] = e.to;
        g.weight[pos] = e.weight;
    }
    return g;
}

Graph reverse(const Graph& g) {
    const Node n = g.nodes();
    Graph r;
    r.offset.assign(std::size_t{n} + 1, 0);
    for (Node v : g.target) ++r.offset[v + 1];
    for (Node v = 0; v < n; ++v) r.offset[v + 1] += r.offset[v];
    std::vector<std::uint32_t> next(r.offset.begin(), r.offset.end() - 1);
    r.target.resize(g.arcs());
    r.weight.resize(g.arcs());
    for (Node u = 0; u < n; ++u) {
        for (std::uint32_t e = g.offset[u]; e < g.offset[u + 1]; ++e) {
            const std::uint32_t pos = next[g.target[e]]++;
            r.target[pos] = u;
            r.weight[pos] = g.weight[e];
        }
    }
    return r;
}

namespace {

RoadMap make_map(Node nodes, std::span<const Edge> edges, std::vector<Point> points) {
    RoadMap m;
    m.graph = build_csr(nodes, edges);
    m.reverse = reverse(m.graph);
    m.points = std::move(points);
    return m;
}

std::string read_file(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) throw std::runtime_error("cannot open " + path);
    return {std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>()};
}

// The largest strongly connected component (Kosaraju's algorithm with an
// explicit stack), renumbered from 0.
RoadMap largest_scc(Node nodes, const std::vector<Edge>& edges, const std::vector<Point>& points) {
    if (nodes == 0 || edges.empty()) throw std::runtime_error("empty graph");
    Graph g = build_csr(nodes, edges);
    Graph r = reverse(g);
    std::vector<Node> finish;
    finish.reserve(nodes);
    std::vector<std::uint8_t> seen(nodes, 0);
    std::vector<std::pair<Node, std::uint32_t>> dfs_stack;
    for (Node s = 0; s < nodes; ++s) {
        if (seen[s]) continue;
        dfs_stack.push_back({s, g.offset[s]});
        seen[s] = 1;
        while (!dfs_stack.empty()) {
            auto& [u, e] = dfs_stack.back();
            if (e < g.offset[u + 1]) {
                Node v = g.target[e++];
                if (!seen[v]) {
                    seen[v] = 1;
                    dfs_stack.push_back({v, g.offset[v]});
                }
            } else {
                finish.push_back(u);
                dfs_stack.pop_back();
            }
        }
    }
    std::vector<Node> comp(nodes, INF);
    std::vector<Node> size;
    std::vector<Node> stack;
    for (auto it = finish.rbegin(); it != finish.rend(); ++it) {
        if (comp[*it] != INF) continue;
        Node c = static_cast<Node>(size.size());
        size.push_back(0);
        stack.push_back(*it);
        comp[*it] = c;
        while (!stack.empty()) {
            Node u = stack.back();
            stack.pop_back();
            ++size[c];
            for (std::uint32_t e = r.offset[u]; e < r.offset[u + 1]; ++e)
                if (comp[r.target[e]] == INF) comp[r.target[e]] = c, stack.push_back(r.target[e]);
        }
    }
    Node big = static_cast<Node>(std::ranges::max_element(size) - size.begin());
    std::vector<Node> id(nodes, INF);
    std::vector<Point> kept;
    for (Node v = 0; v < nodes; ++v)
        if (comp[v] == big) id[v] = static_cast<Node>(kept.size()), kept.push_back(points[v]);
    std::vector<Edge> inside;
    for (const Edge& e : edges)
        if (id[e.from] != INF && id[e.to] != INF) inside.push_back({id[e.from], id[e.to], e.weight});
    const auto kept_nodes = static_cast<Node>(kept.size());
    return make_map(kept_nodes, inside, std::move(kept));
}

}  // namespace

RoadMap road_map(Node width, Node height, std::uint64_t seed) {
    std::mt19937_64 rng(seed);
    std::uniform_real_distribution<double> jitter(-30.0, 30.0), coin(0.0, 1.0);
    const Node n = width * height;
    std::vector<Point> p(n);
    for (Node v = 0; v < n; ++v) p[v] = {(v % width) * 100.0 + jitter(rng), (v / width) * 100.0 + jitter(rng)};
    std::vector<Edge> edges;
    auto link = [&](Node a, Node b) {
        auto w = static_cast<std::uint32_t>(std::lround(std::hypot(p[a].x - p[b].x, p[a].y - p[b].y)));
        edges.push_back({a, b, w});
        edges.push_back({b, a, w});
    };
    for (Node v = 0; v < n; ++v) {
        if (v % width + 1 < width) link(v, v + 1);
        if (v / width + 1 < height && (v % width == 0 || coin(rng) < 0.4)) link(v, v + width);
    }
    std::ranges::shuffle(edges, rng);
    return make_map(n, edges, std::move(p));
}

RoadMap read_dimacs_map(const std::string& gr_path, const std::string& co_path) {
    // The files are untrusted input. Validate the header and bound n before any
    // O(n) allocation, as in week18/graph.cpp.
    constexpr std::uint64_t limit = static_cast<std::uint64_t>(std::numeric_limits<std::int32_t>::max());
    const std::string gr_text = read_file(gr_path);
    auto bad_gr = [&](const char* what) { return std::runtime_error(gr_path + ": " + what); };

    Node nodes = 0;
    bool header = false;
    std::vector<Edge> edges;
    const char* p = gr_text.data();
    const char* end = p + gr_text.size();
    auto parse_u64 = [&](std::uint64_t& x) {
        while (p < end && (*p == ' ' || *p == '\t')) ++p;
        auto [next, ec] = std::from_chars(p, end, x);
        if (ec != std::errc{}) throw bad_gr("bad number");
        p = next;
    };
    auto check_gr_eol = [&] {
        while (p < end && (*p == ' ' || *p == '\t')) ++p;
        if (p < end && *p != '\n' && *p != '\r') throw bad_gr("unexpected trailing text");
    };
    while (p < end) {
        const char kind = *p++;
        if (kind == 'p') {  // p sp <nodes> <arcs>
            if (header) throw bad_gr("two p lines");
            if (p >= end || (*p != ' ' && *p != '\t')) throw bad_gr("bad p line");
            while (p < end && (*p == ' ' || *p == '\t')) ++p;
            const char* tok = p;
            while (p < end && *p != ' ' && *p != '\t' && *p != '\n' && *p != '\r') ++p;
            if (std::string_view(tok, static_cast<std::size_t>(p - tok)) != "sp") throw bad_gr("expected 'p sp'");
            std::uint64_t n = 0, m = 0;
            parse_u64(n);
            parse_u64(m);
            check_gr_eol();
            if (n == 0 || n > limit) throw bad_gr("the number of nodes is 0 or too large");
            nodes = static_cast<Node>(n);
            edges.reserve(std::min<std::uint64_t>(m, gr_text.size() / 8));  // An arc line has at least 8 bytes.
            header = true;
        } else if (kind == 'a') {  // a <from> <to> <weight>, nodes from 1
            if (!header) throw bad_gr("an arc before the p line");
            if (p >= end || (*p != ' ' && *p != '\t')) throw bad_gr("bad a line");
            std::uint64_t u = 0, v = 0, w = 0;
            parse_u64(u);
            parse_u64(v);
            parse_u64(w);
            check_gr_eol();
            if (u == 0 || u > nodes || v == 0 || v > nodes) throw bad_gr("a node number outside 1 ... n");
            if (w > limit) throw bad_gr("a weight above 2^31 - 1");
            edges.push_back({static_cast<Node>(u - 1), static_cast<Node>(v - 1), static_cast<std::uint32_t>(w)});
        }
        while (p < end && *p != '\n') ++p;
        if (p < end) ++p;
    }
    if (!header) throw bad_gr("no p line");
    if (edges.empty()) throw bad_gr("empty graph");

    const std::string co_text = read_file(co_path);
    // Bound n against what the two files can actually describe so a tiny file
    // cannot force a multi-gigabyte points/SCC allocation.
    const std::size_t max_nodes = std::max<std::size_t>(edges.size() * 2, (co_text.size() + 1) / 7);
    if (nodes > max_nodes) throw bad_gr("the number of nodes exceeds the file size");

    std::vector<Point> points(nodes);
    const double c = std::cos(41.0 * std::numbers::pi / 180.0);
    auto bad_co = [&](const char* what) { return std::runtime_error(co_path + ": " + what); };
    const char* cp = co_text.data();
    const char* cend = cp + co_text.size();
    while (cp < cend) {
        const char kind = *cp++;
        if (kind == 'v') {  // v <node> <longitude> <latitude>
            if (cp >= cend || (*cp != ' ' && *cp != '\t')) throw bad_co("bad v line");
            std::array<long long, 3> x{};
            for (long long& value : x) {
                while (cp < cend && (*cp == ' ' || *cp == '\t')) ++cp;
                auto [next, ec] = std::from_chars(cp, cend, value);
                if (ec != std::errc{}) throw bad_co("bad number");
                cp = next;
            }
            while (cp < cend && (*cp == ' ' || *cp == '\t')) ++cp;
            if (cp < cend && *cp != '\n' && *cp != '\r') throw bad_co("unexpected trailing text");
            if (x[0] < 1 || x[0] > static_cast<long long>(nodes)) throw bad_co("a node number outside 1 ... n");
            points[static_cast<Node>(x[0] - 1)] = {static_cast<double>(x[1]) * c, static_cast<double>(x[2])};
        }
        while (cp < cend && *cp != '\n') ++cp;
        if (cp < cend) ++cp;
    }
    return largest_scc(nodes, edges, points);
}

RoadMap benchmark_map() {
    for (std::string dir : {"data/", "../data/", "../../data/"}) {
        std::string gr = dir + "USA-road-d.NY.gr", co = dir + "USA-road-d.NY.co";
        if (!std::filesystem::exists(gr) || !std::filesystem::exists(co)) continue;
        std::println("map: {} and {}", gr, co);
        return read_dimacs_map(gr, co);
    }
    std::println("map: road_map(514, 514, 42) (download New York with tools/download_dimacs.sh)");
    return road_map(514, 514, 42);
}

std::vector<Query> random_queries(Node nodes, std::size_t count, std::uint64_t seed) {
    if (nodes == 0) return {};
    std::mt19937_64 rng(seed);
    std::uniform_int_distribution<Node> node(0, nodes - 1);
    std::vector<Query> q(count);
    for (auto& [s, t] : q) s = node(rng), t = node(rng);
    return q;
}

}  // namespace w19
