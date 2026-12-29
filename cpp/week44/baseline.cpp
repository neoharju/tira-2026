// The simple versions that run on the host.
#include <algorithm>
#include <atomic>
#include <functional>
#include <numeric>
#include <queue>

#include "tasks.hpp"

namespace w44::baseline {

void bfs(const HostGraph& graph, std::uint32_t source, std::vector<std::uint32_t>& dist) {
    std::ranges::fill(dist, unreached);
    std::vector<std::uint32_t> queue{source};
    dist[source] = 0;
    for (std::size_t i = 0; i < queue.size(); ++i) {
        const std::uint32_t v = queue[i];
        for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) {
            const std::uint32_t w = graph.target[e];
            if (dist[w] == unreached) dist[w] = dist[v] + 1, queue.push_back(w);
        }
    }
}

void dijkstra(const HostGraph& graph, std::uint32_t source, std::vector<std::uint32_t>& dist) {
    std::ranges::fill(dist, unreached);
    // The keys have the distance in the high 32 bits and the node in the low 32 bits, as in week 18.
    std::priority_queue<std::uint64_t, std::vector<std::uint64_t>, std::greater<>> heap;
    dist[source] = 0;
    heap.push(source);
    while (!heap.empty()) {
        const auto v = static_cast<std::uint32_t>(heap.top()), d = static_cast<std::uint32_t>(heap.top() >> 32);
        heap.pop();
        if (d != dist[v]) continue;
        for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) {
            const std::uint32_t w = graph.target[e], length = d + graph.weight[e];
            if (length < dist[w]) dist[w] = length, heap.push(std::uint64_t{length} << 32 | w);
        }
    }
}

void components(const HostGraph& graph, std::vector<std::uint32_t>& component) {
    std::iota(component.begin(), component.end(), 0u);
    const auto find = [&](std::uint32_t v) {
        while (component[v] != v) v = component[v] = component[component[v]];
        return v;
    };
    for (std::uint32_t v = 0; v < graph.nodes(); ++v)
        for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1] && graph.target[e] < v; ++e) {
            const std::uint32_t a = find(v), b = find(graph.target[e]);
            component[std::max(a, b)] = std::min(a, b);  // the root is the smallest node of its tree
        }
    for (std::uint32_t v = 0; v < graph.nodes(); ++v) component[v] = component[component[v]];  // the parent has the right root already
}

void bfs_all_cores(const HostGraph& graph, std::uint32_t source, std::vector<std::uint32_t>& dist) {
    std::ranges::fill(dist, unreached);
    std::vector<std::uint32_t> frontier{source}, next;
    dist[source] = 0;
    std::size_t edges_left = graph.edges(), reached = 1;  // the edges of the nodes that weren't in a frontier yet
    bool pull = false;
    for (std::uint32_t level = 0; reached != 0; ++level) {
        if (!pull) {
            std::size_t edges = 0;
            for (const std::uint32_t v : frontier) edges += graph.first[v + 1] - graph.first[v];
            edges_left -= edges;
            pull = edges > edges_left / 14;
        }
        reached = 0;
        if (pull) {  // each node without a distance looks for a neighbour in the level
#pragma omp parallel for schedule(dynamic, 1024) reduction(+ : reached)
            for (std::uint32_t v = 0; v < graph.nodes(); ++v) {
                if (std::atomic_ref{dist[v]}.load(std::memory_order_relaxed) != unreached) continue;
                for (std::uint32_t e = graph.first[v]; e < graph.first[v + 1]; ++e) {
                    if (std::atomic_ref{dist[graph.target[e]]}.load(std::memory_order_relaxed) != level) continue;
                    std::atomic_ref{dist[v]}.store(level + 1, std::memory_order_relaxed);
                    ++reached;
                    break;
                }
            }
            continue;
        }
        next.clear();
#pragma omp parallel
        {
            std::vector<std::uint32_t> mine;
#pragma omp for schedule(dynamic, 64) nowait
            for (std::size_t i = 0; i < frontier.size(); ++i)
                for (std::uint32_t e = graph.first[frontier[i]]; e < graph.first[frontier[i] + 1]; ++e) {
                    const std::atomic_ref neighbour{dist[graph.target[e]]};
                    std::uint32_t old = neighbour.load(std::memory_order_relaxed);
                    if (old == unreached && neighbour.compare_exchange_strong(old, level + 1, std::memory_order_relaxed)) mine.push_back(graph.target[e]);
                }
#pragma omp critical
            next.insert(next.end(), mine.begin(), mine.end());
        }
        reached = next.size();
        frontier.swap(next);
    }
}

}  // namespace w44::baseline
