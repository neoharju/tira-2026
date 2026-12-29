// Week 46: the functions that you write. Each one is in its own file (task1_nearest.cu, ...). The tests are in test.cpp and the
// speed goals in bench.cpp. The vectors, the lists, the codes and the graph are described in vectors.hpp.
//
// All functions start kernels on the stream, and all spans are in the memory of the GPU. A function doesn't have to wait for
// its last kernel: the caller does this. You can make buffers for other data that you need, and use CUB.
//
// All distances are exact: they're sums of 128 squares of whole numbers, so they're smaller than 2^24. The number of queries
// and the number of vectors are multiples of 32.
#pragma once
#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>
#include <memory>

#include "vectors.hpp"

namespace w46 {

// Task 1. best[q] is the best result for the query q among all vectors.
void nearest(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<Result> best);

// Task 2. The k best results for each query among all vectors: best[q * k] is the best one for the query q, best[q * k + 1] the
// second one, and so on. k is at most 128, and there are at least k vectors.
void search(cuda::stream_ref stream, Vectors queries, Vectors vectors, int k, span<Result> best);

// Task 3. The second half of a step of k-means. The vector v belongs to the centroid nearest[v]. Each centroid moves to the mean
// of its vectors: each of its 128 numbers is the sum of the numbers of these vectors, divided by their count and rounded to the
// nearest integer (up, if it's in the middle). A centroid without vectors stays where it is. sizes[c] is the count for the
// centroid c. No centroid has more than 2^24 vectors.
void move_centroids(cuda::stream_ref stream, Vectors vectors, span<const std::uint32_t> nearest, span<Vector> centroids, span<std::uint32_t> sizes);

// Task 4. The k best results for each query among the vectors of some lists. With p lists for each query, the query q looks into
// the lists probes[q * p] to probes[q * p + p - 1]. They're all different, and the nearest one comes first. The results have the
// numbers of the vectors from `ids`. If the lists of a query have fewer than k vectors, no_result follows. k is at most 128.
void search_lists(cuda::stream_ref stream, Vectors queries, Lists lists, span<const std::uint32_t> probes, int k, span<Result> best);

// Task 5. The k best results for each query among all codes, with the distances to the vectors that the codes stand for. k is at
// most 128, and there are at least k codes.
void search_codes(cuda::stream_ref stream, Vectors queries, Codes codes, int k, span<Result> best);

// Task 6. The search in a graph. For each query, we keep a list with the `size` best results so far.
//
// 1. The 32 vectors starts[q * 32] to starts[q * 32 + 31], which are all different, go to the list of the query q.
// 2. We take the best vector of the list that hasn't been expanded yet, and expand it: its 32 neighbours in the graph go to the
//    list, too. We repeat this until all vectors of the list have been expanded.
//
// When vectors go to the list, the `size` best ones stay, and no vector is in the list twice. So it doesn't matter in which order
// they go there. The k best results of the list are the results of the search. k <= size <= 64, and `size` is at least 10.
void search_graph(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<const std::uint32_t> graph, span<const std::uint32_t> starts, int size, int k,
                  span<Result> best);

// Task 7. A graph for task 6. near[v * 64] to near[v * 64 + 63] are the 64 nearest neighbours of the vector v, nearest first.
//
// 1. The edge from v to its neighbour with the rank r (from 0 to 63) has a detour over z if z is a neighbour of v with a rank
//    smaller than r, and this neighbour with the rank r is also a neighbour of z, again with a rank smaller than r. We count the
//    detours of each edge. The 32 edges with the fewest detours stay (the one with the smaller rank, if they're equal), and we
//    call them the best edges of v. They're ordered by the number of detours, and then by the rank.
// 2. The first 16 edges of v in the new graph are the first 16 of its best edges.
// 3. Then come the vectors w that have v among their best edges, first the ones with v at their place 0, then the ones with v at
//    their place 1, and so on, and with equal places, the smaller w first.
// 4. Then come the other best edges of v.
// A vector that is already there is left out, and we stop when v has 32 edges.
void make_graph(cuda::stream_ref stream, span<const std::uint32_t> near, span<std::uint32_t> graph);

// Task 8. An index of your choice. make_index makes it from the vectors, and it has 20 seconds for a million of them. The vectors
// stay where they are as long as the index exists. `search` finds 10 results for each query, best first and all different, and
// the recall@10 has to be at least 0.95 for queries that are similar to the vectors. The distances have to be the exact ones.
struct Index {
    virtual ~Index() = default;
    virtual void search(cuda::stream_ref stream, Vectors queries, span<Result> best) = 0;
};
[[nodiscard]] std::unique_ptr<Index> make_index(cuda::stream_ref stream, Vectors vectors);

// Simple versions for comparison (baseline.cu). The benchmarks compare your speed with them.
namespace baseline {

// Each block takes one query, and each of its threads calculates the distances to some of the vectors, one after the other. A
// thread keeps the best results that it has seen, and at the end, the threads of the block compare their results.
void nearest(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<Result> best);
void search(cuda::stream_ref stream, Vectors queries, Vectors vectors, int k, span<Result> best);
void search_lists(cuda::stream_ref stream, Vectors queries, Lists lists, span<const std::uint32_t> probes, int k, span<Result> best);

// The same with a table for the query in the shared memory, as in week 23.
void search_codes(cuda::stream_ref stream, Vectors queries, Codes codes, int k, span<Result> best);

// One thread for each vector. It adds its 128 numbers to the sums of its centroid with atomic operations.
void move_centroids(cuda::stream_ref stream, Vectors vectors, span<const std::uint32_t> nearest, span<Vector> centroids, span<std::uint32_t> sizes);

// A block with 32 threads for each query. Each of them calculates the distance to one of the neighbours, and then the first
// thread puts the results into the list.
void search_graph(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<const std::uint32_t> graph, span<const std::uint32_t> starts, int size, int k,
                  span<Result> best);

// A block for each vector. The thread with the rank r looks for the detours of the edge with the rank r, one after the other.
void make_graph(cuda::stream_ref stream, span<const std::uint32_t> near, span<std::uint32_t> graph);

// Lists, and the simple search in the 8 lists that are nearest to the query.
[[nodiscard]] std::unique_ptr<Index> make_index(cuda::stream_ref stream, Vectors vectors);

}  // namespace baseline

}  // namespace w46
