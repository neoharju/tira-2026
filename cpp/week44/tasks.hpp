// Week 44: the functions that you write. Each one is in its own file (task1_pagerank.cu, ...). The tests are in test.cpp
// and the speed goals in bench.cpp.
//
// All functions start kernels on the stream. The arrays of the graph and all spans are in the memory of the GPU. A function
// without a result doesn't have to wait for its last kernel: the caller does this. A function that returns a number has to
// wait, because the number is needed on the host. You can make buffers for other data that you need. No graph has more than
// 2^30 edges, and no path is longer than 2^31 - 1.
//
// You can use the scans, reductions and filters of CUB in all tasks.
#pragma once
#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>
#include <vector>

#include "graph.hpp"

namespace w44 {

// Task 1. One step of PageRank (week 22). share[u] is the rank of the node u, divided by the number of its neighbours. The
// new rank next[v] is 0.15 / n + 0.85 * (the sum of share[u] for all neighbours u of v), where n is the number of nodes.
// The tests accept the errors that come from another order of the additions.
void pagerank_step(cuda::stream_ref stream, Graph graph, span<const float> share, span<float> next);

// Task 2. A breadth-first search without a queue: in each round, all nodes of the graph have a thread. dist[v] is the
// number of edges on the shortest path from the node `source` to v, or `unreached`.
void bfs_all_nodes(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist);

// Task 3. One round of a breadth-first search, for a graph whose nodes have few neighbours. `frontier` has all nodes with
// the distance `level`, each of them once. Their neighbours with the distance `unreached` get the distance level + 1. They
// also come to the front of `next`, each of them once and in any order, and the function returns their number. next has
// room for all nodes, and its other places can have any values at the end.
[[nodiscard]] std::uint32_t next_frontier(cuda::stream_ref stream, Graph graph, span<const std::uint32_t> frontier, std::uint32_t level,
                                          span<std::uint32_t> dist, span<std::uint32_t> next);

// Task 4. The same as task 3, for a graph in which some nodes have very many neighbours.
[[nodiscard]] std::uint32_t next_frontier_by_edges(cuda::stream_ref stream, Graph graph, span<const std::uint32_t> frontier, std::uint32_t level,
                                                   span<std::uint32_t> dist, span<std::uint32_t> next);

// Task 5. The same result as in task 2, as fast as you can.
void bfs(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist);

// Task 6. dist[v] is the length of the shortest path from the node `source` to v, or `unreached`. The length of a path is
// the sum of the weights of its edges.
void shortest_paths(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist);

// Task 7. The same result as in task 6, but only the nodes with a distance below a limit go on, and the others wait. The limit
// starts at `delta` (at least 1). When there are no nodes below it any more, it goes up by `delta`, or directly to the nearest
// one of the nodes that wait.
void shortest_paths_near_far(cuda::stream_ref stream, Graph graph, std::uint32_t source, std::uint32_t delta, span<std::uint32_t> dist);

// Task 8. component[v] is the smallest number of all nodes that are in the same component as v.
void components(cuda::stream_ref stream, Graph graph, span<std::uint32_t> component);

// Simple versions for comparison (baseline.cu and baseline.cpp). The benchmarks compare your speed with them.
namespace baseline {

// On the GPU: one thread for each node.
void pagerank_step(cuda::stream_ref stream, Graph graph, span<const float> share, span<float> next);

// On the GPU: in each round, all nodes look at their distance, and the ones of the last round write to their neighbours.
void bfs_all_nodes(cuda::stream_ref stream, Graph graph, std::uint32_t source, span<std::uint32_t> dist);

// On the GPU: one thread for each node of the frontier. Then a filter over all nodes finds the next frontier.
[[nodiscard]] std::uint32_t next_frontier(cuda::stream_ref stream, Graph graph, span<const std::uint32_t> frontier, std::uint32_t level,
                                          span<std::uint32_t> dist, span<std::uint32_t> next);

// On the GPU: the smallest number goes from neighbour to neighbour, one edge in each round.
void components(cuda::stream_ref stream, Graph graph, span<std::uint32_t> component);

// On the host with one core: a search with a queue (week 8), Dijkstra's algorithm (week 14) and union-find (week 15).
void bfs(const HostGraph& graph, std::uint32_t source, std::vector<std::uint32_t>& dist);
void dijkstra(const HostGraph& graph, std::uint32_t source, std::vector<std::uint32_t>& dist);
void components(const HostGraph& graph, std::vector<std::uint32_t>& component);

// On the host with all cores: a breadth-first search in both directions.
void bfs_all_cores(const HostGraph& graph, std::uint32_t source, std::vector<std::uint32_t>& dist);

}  // namespace baseline

}  // namespace w44
