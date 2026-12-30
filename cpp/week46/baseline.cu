// The simple versions.
#include <algorithm>
#include <bit>
#include <cub/device/device_radix_sort.cuh>
#include <cuda/atomic>
#include <cuda/launch>
#include <cuda/std/cstring>
#include <cuda/std/memory>
#include <stdexcept>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w46::baseline {

namespace {

constexpr auto relaxed = cuda::std::memory_order_relaxed;
constexpr int most_results = 128;  // the largest k

void check(cudaError_t error) {
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

__device__ std::uint32_t distance(const Vector& a, const Vector& b) {
    int sum = 0;
    for (int w = 0; w < dimensions / 4; ++w) {
        const std::uint32_t x = a.words[w], y = b.words[w];
        for (int shift = 0; shift < 32; shift += 8) {
            const int difference = static_cast<int>(x >> shift & 255) - static_cast<int>(y >> shift & 255);
            sum += difference * difference;
        }
    }
    return static_cast<std::uint32_t>(sum);
}

// The k best results that a thread has seen, in increasing order.
struct Best {
    int k;
    Result list[most_results];

    __device__ explicit Best(int many) : k(many) {
        for (int i = 0; i < k; ++i) list[i] = no_result;
    }
    __device__ void add(Result r) {
        if (r >= list[k - 1]) return;
        int i = k - 1;
        for (; i > 0 && list[i - 1] > r; --i) list[i] = list[i - 1];
        list[i] = r;
    }
};

// The sources of the results. Each of them gives the thread its share of the results for a query.
struct AllVectors {
    Vectors queries, vectors;
    __device__ void operator()(std::uint32_t query, std::uint32_t thread, std::uint32_t threads, Best& best) const {
        for (std::uint32_t v = thread; v < vectors.size(); v += threads) best.add(result(distance(queries[query], vectors[v]), v));
    }
};

struct SomeLists {
    Vectors queries;
    Lists lists;
    span<const std::uint32_t> probes;
    std::uint32_t each;  // the number of lists for a query
    __device__ void operator()(std::uint32_t query, std::uint32_t thread, std::uint32_t threads, Best& best) const {
        for (std::uint32_t p = 0; p < each; ++p) {
            const std::uint32_t list = probes[query * each + p];
            for (std::uint32_t v = lists.first[list] * 32 + thread; v < lists.first[list + 1] * 32; v += threads)
                if (lists.ids[v] != none) best.add(result(distance(queries[query], lists.vectors[v]), lists.ids[v]));
        }
    }
};

struct AllCodes {
    Vectors queries;
    Codes codes;
    __device__ void operator()(std::uint32_t query, std::uint32_t thread, std::uint32_t threads, Best& best) const {
        __shared__ std::uint32_t table[parts][part_centroids];  // the distance from each part of the query to each centroid
        for (std::uint32_t i = thread; i < parts * part_centroids; i += threads) {
            const std::uint32_t part = i / part_centroids;
            const std::uint32_t* mine = &queries[query].words[part * 2];
            const std::uint64_t centroid = codes.book[i];
            int sum = 0;
            for (int d = 0; d < 8; ++d) {
                const int difference = static_cast<int>(mine[d / 4] >> (d % 4 * 8) & 255) - static_cast<int>(centroid >> (d * 8) & 255);
                sum += difference * difference;
            }
            table[part][i % part_centroids] = static_cast<std::uint32_t>(sum);
        }
        __syncthreads();
        for (std::size_t v = thread; v < codes.codes.size(); v += threads) {
            std::uint32_t code[4];
            cuda::std::memcpy(code, cuda::std::assume_aligned<16>(&codes.codes[v]), sizeof code);  // all 16 bytes with one load
            std::uint32_t sum = 0;
            for (int part = 0; part < parts; ++part) sum += table[part][code[part / 4] >> (part % 4 * 8) & 255];
            best.add(result(sum, static_cast<std::uint32_t>(v)));
        }
    }
};

template <class Source>
__global__ void one_query_kernel(Source source, int k, span<Result> out) {
    __shared__ Result least;
    const auto query = static_cast<std::uint32_t>(cuda::block.rank(cuda::grid));
    const auto thread = static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::block));
    Best best{k};
    source(query, thread, static_cast<std::uint32_t>(cuda::gpu_thread.count(cuda::block)), best);
    // The best result of the block comes from the first place of a list. The thread that has it goes on to its next place.
    int next = 0;
    for (int i = 0; i < k; ++i) {
        __syncthreads();
        if (thread == 0) least = no_result;
        __syncthreads();
        const Result mine = next < k ? best.list[next] : no_result;
        cuda::atomic_ref<Result, cuda::thread_scope_block>{least}.fetch_min(mine, relaxed);
        __syncthreads();
        if (mine == least) ++next;
        if (thread == 0) out[query * static_cast<std::uint32_t>(k) + static_cast<std::uint32_t>(i)] = least;
    }
}

template <class Source>
void for_each_query(cuda::stream_ref stream, std::uint32_t queries, Source source, int k, span<Result> best) {
    if (queries == 0) return;
    cuda::launch(stream, cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(static_cast<unsigned int>(queries))), one_query_kernel<Source>, source, k, best);
}

__global__ void add_kernel(Vectors vectors, span<const std::uint32_t> nearest, span<std::uint32_t> sums, span<std::uint32_t> sizes) {
    const std::size_t v = cuda::gpu_thread.rank(cuda::grid);
    if (v >= nearest.size()) return;
    const std::uint32_t c = nearest[v];
    cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>{sizes[c]}.fetch_add(1, relaxed);
    for (std::uint32_t d = 0; d < dimensions; ++d) {
        const std::uint32_t number = vectors.values[v].words[d / 4] >> (d % 4 * 8) & 255;
        cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>{sums[c * dimensions + d]}.fetch_add(number, relaxed);
    }
}

__global__ void mean_kernel(span<const std::uint32_t> sums, span<const std::uint32_t> sizes, span<Vector> centroids) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);  // one thread for each word
    const std::size_t c = i / 32, w = i % 32;
    if (c >= centroids.size() || sizes[c] == 0) return;
    std::uint32_t word = 0;
    for (std::size_t b = 0; b < 4; ++b) word |= (sums[i * 4 + b] + sizes[c] / 2) / sizes[c] << (8 * b);
    centroids[c].words[w] = word;
}

// The first thread takes care of the list, and all threads calculate the distances to the new vectors.
__global__ void graph_kernel(Vectors queries, Vectors vectors, span<const std::uint32_t> graph, span<const std::uint32_t> starts, int size, int k, span<Result> best) {
    __shared__ Result list[64], fresh[32];
    __shared__ bool expanded[64];
    __shared__ std::uint32_t next;
    const auto query = static_cast<std::uint32_t>(cuda::block.rank(cuda::grid));
    const auto lane = static_cast<int>(cuda::gpu_thread.rank(cuda::block));
    const auto visit = [&](std::uint32_t id) {
        fresh[lane] = result(distance(queries[query], vectors[id]), id);
        __syncthreads();
        if (lane == 0) {
            for (const Result r : fresh) {
                int i = size;
                bool there = false;
                for (int j = 0; j < size; ++j) there |= list[j] == r;
                if (there || r >= list[size - 1]) continue;
                for (i = size - 1; i > 0 && list[i - 1] > r; --i) list[i] = list[i - 1], expanded[i] = expanded[i - 1];
                list[i] = r, expanded[i] = false;
            }
            next = none;
            for (int j = size - 1; j >= 0; --j)
                if (list[j] != no_result && !expanded[j]) next = static_cast<std::uint32_t>(j);
            if (next != none) expanded[next] = true, next = id_of(list[next]);
        }
        __syncthreads();
        return next;
    };
    if (lane == 0)
        for (int i = 0; i < 64; ++i) list[i] = no_result, expanded[i] = false;
    __syncthreads();
    for (std::uint32_t node = visit(starts[query * 32 + static_cast<std::uint32_t>(lane)]); node != none;) node = visit(graph[node * degree + static_cast<std::uint32_t>(lane)]);
    if (lane == 0)
        for (int i = 0; i < k; ++i) best[query * static_cast<std::uint32_t>(k) + static_cast<std::uint32_t>(i)] = list[i];
}

// best[v * 32 + i]: the edge of v at the place i, when the edges are ordered by their detours and then by their ranks.
__global__ void detour_kernel(span<const std::uint32_t> near, span<std::uint32_t> best) {
    __shared__ std::uint32_t detours[near_degree];
    const auto v = static_cast<std::uint32_t>(cuda::block.rank(cuda::grid)), rank = static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::block));
    const std::uint32_t y = near[v * near_degree + rank];
    std::uint32_t count = 0;
    for (std::uint32_t i = 0; i < rank; ++i) {
        const std::uint32_t z = near[v * near_degree + i];
        for (std::uint32_t j = 0; j < rank; ++j) count += near[z * near_degree + j] == y;
    }
    detours[rank] = count;
    __syncthreads();
    std::uint32_t place = 0;
    for (std::uint32_t r = 0; r < near_degree; ++r) place += detours[r] < count || (detours[r] == count && r < rank);
    if (place < degree) best[v * degree + place] = y;
}

// All edges, first the ones at the place 0, and so on.
__global__ void edges_kernel(span<const std::uint32_t> best, span<std::uint32_t> to, span<std::uint32_t> from) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid), n = best.size() / degree;
    if (i >= best.size()) return;
    to[i] = best[i % n * degree + i / n];
    from[i] = static_cast<std::uint32_t>(i % n);
}

__global__ void first_kernel(span<const std::uint32_t> to, span<std::uint32_t> first) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i < to.size() && (i == 0 || to[i] != to[i - 1])) first[to[i]] = static_cast<std::uint32_t>(i);
}

__global__ void both_directions_kernel(span<const std::uint32_t> best, span<const std::uint32_t> to, span<const std::uint32_t> from, span<const std::uint32_t> first, span<std::uint32_t> graph) {
    const std::size_t v = cuda::gpu_thread.rank(cuda::grid);
    if (v >= first.size()) return;
    std::uint32_t list[degree];
    int count = 0;
    const auto add = [&](std::uint32_t w) {
        for (int i = 0; i < count; ++i)
            if (list[i] == w) return;
        if (count < degree) list[count++] = w;
    };
    for (int i = 0; i < degree / 2; ++i) add(best[v * degree + i]);
    if (first[v] != none)
        for (std::size_t i = first[v]; i < to.size() && to[i] == v && count < degree; ++i) add(from[i]);
    for (int i = degree / 2; i < degree; ++i) add(best[v * degree + i]);
    for (int i = 0; i < degree; ++i) graph[v * degree + i] = list[i];
}

__global__ void ids_kernel(span<const Result> from, span<std::uint32_t> to) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i < to.size()) to[i] = id_of(from[i]);
}

struct SimpleIndex : Index {
    GpuLists lists;
    explicit SimpleIndex(GpuLists made) : lists(std::move(made)) {}
    void search(cuda::stream_ref stream, Vectors queries, span<Result> best) override {
        const Lists view = lists.view();
        const int each = static_cast<int>(std::min<std::uint32_t>(8, view.centroids.size()));
        auto near = tira::gpu_buffer<Result>(stream, std::size_t{queries.size()} * each);
        auto probes = tira::gpu_buffer<std::uint32_t>(stream, near.size());
        baseline::search(stream, queries, view.centroids, each, near);
        if (!near.empty()) cuda::launch(stream, tira::distribute<256>(near.size()), ids_kernel, near, probes);
        baseline::search_lists(stream, queries, view, probes, 10, best);
    }
};

}  // namespace

void nearest(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<Result> best) { baseline::search(stream, queries, vectors, 1, best); }

void search(cuda::stream_ref stream, Vectors queries, Vectors vectors, int k, span<Result> best) { for_each_query(stream, queries.size(), AllVectors{queries, vectors}, k, best); }

void search_lists(cuda::stream_ref stream, Vectors queries, Lists lists, span<const std::uint32_t> probes, int k, span<Result> best) {
    if (queries.size() == 0) return;
    for_each_query(stream, queries.size(), SomeLists{queries, lists, probes, static_cast<std::uint32_t>(probes.size() / queries.size())}, k, best);
}

void search_codes(cuda::stream_ref stream, Vectors queries, Codes codes, int k, span<Result> best) { for_each_query(stream, queries.size(), AllCodes{queries, codes}, k, best); }

void move_centroids(cuda::stream_ref stream, Vectors vectors, span<const std::uint32_t> nearest, span<Vector> centroids, span<std::uint32_t> sizes) {
    auto sums = tira::gpu_buffer<std::uint32_t>(stream, centroids.size() * dimensions);
    cuda::fill_bytes(stream, sums, 0);
    cuda::fill_bytes(stream, sizes, 0);
    if (vectors.size() > 0) cuda::launch(stream, tira::distribute<256>(vectors.size()), add_kernel, vectors, nearest, sums, sizes);
    if (!centroids.empty()) cuda::launch(stream, tira::distribute<256>(centroids.size() * 32), mean_kernel, sums, sizes, centroids);
}

void search_graph(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<const std::uint32_t> graph, span<const std::uint32_t> starts, int size, int k, span<Result> best) {
    if (queries.size() == 0) return;
    cuda::launch(stream, cuda::make_config(cuda::block_dims<32>(), cuda::grid_dims(static_cast<unsigned int>(queries.size()))), graph_kernel, queries, vectors, graph, starts, size, k, best);
}

void make_graph(cuda::stream_ref stream, span<const std::uint32_t> near, span<std::uint32_t> graph) {
    const std::size_t n = graph.size() / degree;
    if (n == 0) return;
    auto best = tira::gpu_buffer<std::uint32_t>(stream, graph.size());
    cuda::launch(stream, cuda::make_config(cuda::block_dims<near_degree>(), cuda::grid_dims(static_cast<unsigned int>(n))), detour_kernel, near, best);
    auto to = tira::gpu_buffer<std::uint32_t>(stream, graph.size()), from = tira::gpu_buffer<std::uint32_t>(stream, graph.size());
    auto sorted_to = tira::gpu_buffer<std::uint32_t>(stream, graph.size()), sorted_from = tira::gpu_buffer<std::uint32_t>(stream, graph.size());
    cuda::launch(stream, tira::distribute<256>(graph.size()), edges_kernel, best, to, from);
    // The sort is stable, so the edges to the same vector keep their order.
    check(cub::DeviceRadixSort::SortPairs(to.data(), sorted_to.data(), from.data(), sorted_from.data(), graph.size(), 0, std::bit_width(n - 1), stream.get()));
    auto first = tira::gpu_buffer<std::uint32_t>(stream, n);
    cuda::fill_bytes(stream, first, 0xff);
    cuda::launch(stream, tira::distribute<256>(graph.size()), first_kernel, sorted_to, first);
    cuda::launch(stream, tira::distribute<256>(n), both_directions_kernel, best, sorted_to, sorted_from, first, graph);
}

std::unique_ptr<Index> make_index(cuda::stream_ref stream, Vectors vectors) {
    int lists = 32;
    while (std::size_t(lists) * lists < vectors.size()) lists *= 2;  // about the square root of the number of vectors
    return std::make_unique<SimpleIndex>(make_lists(stream, vectors, std::min<int>(lists, static_cast<int>(vectors.size()))));
}

}  // namespace w46::baseline
