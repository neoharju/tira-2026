// Speed goals for week 46. Run them with the preset gpu: ./w46_bench [task]
// The vectors, the queries and the results are in the memory of the GPU. The times have the launch of the kernels and the wait
// for their end, but not the copy of the queries, and not the time to make the lists, the codes or the graph.
#include <algorithm>
#include <memory>
#include <print>
#include <random>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w46;

namespace {

constexpr std::size_t million = 31'250 * 32;

// A search against its simple version. Both get the same new queries in each round.
template <class Baseline, class Yours>
bool bench_search(const char* name, cuda::stream_ref stream, std::size_t many, int k, Baseline baseline, Yours yours, int rounds, std::uint64_t salt, double goal) {
    const std::size_t count = many * static_cast<std::size_t>(k);
    auto want = tira::gpu_buffer<Result>(stream, count), got = tira::gpu_buffer<Result>(stream, count);
    GpuVectors queries(stream, many);
    auto t = tira::compare_fresh([&](std::uint64_t seed) { queries = GpuVectors(stream, benchmark_queries(many, seed)), stream.sync(); },
                                 [&] { baseline(stream, queries.view(), want), stream.sync(); }, [&] { yours(stream, queries.view(), got), stream.sync(); },
                                 [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, rounds, salt);
    return tira::report(name, t, goal);
}

bool bench_nearest() {
    cuda::stream stream{tira::gpu()};
    const GpuVectors vectors(stream, benchmark_vectors(million));
    return bench_search("task1 nearest, 1920 queries", stream, 1920, 1, [&](cuda::stream_ref s, Vectors q, span<Result> best) { baseline::nearest(s, q, vectors.view(), best); },
                        [&](cuda::stream_ref s, Vectors q, span<Result> best) { nearest(s, q, vectors.view(), best); }, 5, 461, 280.0);  // provisional
}

bool bench_k_best() {
    cuda::stream stream{tira::gpu()};
    const GpuVectors vectors(stream, benchmark_vectors(million));
    return bench_search("task2 search, 10 best for 1920 queries", stream, 1920, 10, [&](cuda::stream_ref s, Vectors q, span<Result> best) { baseline::search(s, q, vectors.view(), 10, best); },
                        [&](cuda::stream_ref s, Vectors q, span<Result> best) { search(s, q, vectors.view(), 10, best); }, 5, 462, 210.0);  // provisional
}

bool bench_centroids() {
    cuda::stream stream{tira::gpu()};
    const std::size_t lists = 1024;
    const GpuVectors vectors(stream, benchmark_vectors(million));
    const auto old = tira::to_gpu(stream, random_vectors(lists, 256, 1));
    std::vector<std::uint32_t> values(million);
    auto near = tira::gpu_buffer<std::uint32_t>(stream, million), want_sizes = tira::gpu_buffer<std::uint32_t>(stream, lists), got_sizes = tira::gpu_buffer<std::uint32_t>(stream, lists);
    auto want = tira::gpu_buffer<Vector>(stream, lists), got = tira::gpu_buffer<Vector>(stream, lists);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            // Some of the vectors in the input are the first centroids, and each vector belongs to the nearest one.
            GpuVectors centroids(stream, benchmark_queries(lists, seed));
            auto best = tira::gpu_buffer<Result>(stream, million);
            baseline::nearest(stream, vectors.view(), centroids.view(), best);
            std::ranges::transform(tira::to_host(stream, best), values.begin(), id_of);
            cuda::copy_bytes(stream, values, near);
            cuda::copy_bytes(stream, old, want);
            cuda::copy_bytes(stream, old, got);
            stream.sync();
        },
        [&] { baseline::move_centroids(stream, vectors.view(), near, want, want_sizes), stream.sync(); }, [&] { move_centroids(stream, vectors.view(), near, got, got_sizes), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, want), b = tira::to_host(stream, got);
            return tira::to_host(stream, want_sizes) == tira::to_host(stream, got_sizes) &&
                   std::ranges::equal(a, b, [](const Vector& x, const Vector& y) { return std::ranges::equal(x.words, y.words); });
        },
        15, 463);
    return tira::report("task3 move_centroids, 1024 centroids", t, 9.5);  // provisional
}

bool bench_lists() {
    cuda::stream stream{tira::gpu()};
    const std::size_t many = 10'240, each = 8;
    const GpuVectors vectors(stream, benchmark_vectors(million));
    const GpuLists lists = make_lists(stream, vectors.view(), 1024);
    auto near = tira::gpu_buffer<Result>(stream, many * each);
    std::vector<std::uint32_t> values(near.size());
    auto probes = tira::gpu_buffer<std::uint32_t>(stream, near.size());
    auto want = tira::gpu_buffer<Result>(stream, many * 10), got = tira::gpu_buffer<Result>(stream, many * 10);
    GpuVectors queries(stream, many);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            queries = GpuVectors(stream, benchmark_queries(many, seed));
            baseline::search(stream, queries.view(), lists.centroids.view(), each, near);
            std::ranges::transform(tira::to_host(stream, near), values.begin(), id_of);
            cuda::copy_bytes(stream, values, probes);
            stream.sync();
        },
        [&] { baseline::search_lists(stream, queries.view(), lists.view(), probes, 10, want), stream.sync(); }, [&] { search_lists(stream, queries.view(), lists.view(), probes, 10, got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 9, 464);
    return tira::report("task4 search_lists, 8 of 1024 lists", t, 20.0);  // provisional
}

bool bench_codes() {
    cuda::stream stream{tira::gpu()};
    const GpuVectors vectors(stream, benchmark_vectors(million));
    const GpuCodes codes = make_codes(stream, vectors.view());
    return bench_search("task5 search_codes, 10,240 queries", stream, 10'240, 10, [&](cuda::stream_ref s, Vectors q, span<Result> best) { baseline::search_codes(s, q, codes.view(), 10, best); },
                        [&](cuda::stream_ref s, Vectors q, span<Result> best) { search_codes(s, q, codes.view(), 10, best); }, 5, 465, 12.5);  // provisional
}

// A graph for the first 2^18 vectors, and 32 random nodes for each query as the start.
bool bench_graph() {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = 1 << 18, many = 10'240;
    const GpuVectors vectors(stream, benchmark_vectors(n));
    auto graph = tira::gpu_buffer<std::uint32_t>(stream, n * degree);
    baseline::make_graph(stream, make_neighbours(stream, vectors.view(), 512), graph);
    std::vector<std::uint32_t> values(many * 32);
    auto starts = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    auto want = tira::gpu_buffer<Result>(stream, many * 10), got = tira::gpu_buffer<Result>(stream, many * 10);
    GpuVectors queries(stream, many);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            queries = GpuVectors(stream, benchmark_queries(many, seed));
            std::mt19937_64 rng(seed);
            for (std::size_t i = 0; i < values.size(); ++i) values[i] = static_cast<std::uint32_t>(rng() % (n / 32) * 32 + i % 32);  // 32 different ones for each query
            cuda::copy_bytes(stream, values, starts);
            stream.sync();
        },
        [&] { baseline::search_graph(stream, queries.view(), vectors.view(), graph, starts, 32, 10, want), stream.sync(); },
        [&] { search_graph(stream, queries.view(), vectors.view(), graph, starts, 32, 10, got), stream.sync(); }, [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 9, 466);
    return tira::report("task6 search_graph, a list of 32", t, 4.5);  // provisional
}

bool bench_edges() {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = 1 << 18;
    auto near = tira::gpu_buffer<std::uint32_t>(stream, n * near_degree), want = tira::gpu_buffer<std::uint32_t>(stream, n * degree), got = tira::gpu_buffer<std::uint32_t>(stream, n * degree);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            const GpuVectors vectors(stream, benchmark_queries(n, seed));
            near = make_neighbours(stream, vectors.view(), 512), stream.sync();
        },
        [&] { baseline::make_graph(stream, near, want), stream.sync(); }, [&] { make_graph(stream, near, got), stream.sync(); }, [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 3, 467);
    return tira::report("task7 make_graph, 2^18 vectors", t, 2.4);  // provisional
}

bool bench_index() {
    cuda::stream stream{tira::gpu()};
    const std::size_t many = 10'240;
    const std::vector<Vector> base = benchmark_vectors(million);
    const GpuVectors vectors(stream, base);
    const auto simple = baseline::make_index(stream, vectors.view());
    stream.sync();
    std::unique_ptr<Index> index;
    const double seconds = tira::seconds([&] { index = make_index(stream, vectors.view()), stream.sync(); });
    auto want = tira::gpu_buffer<Result>(stream, many * 10), got = tira::gpu_buffer<Result>(stream, many * 10), exact = tira::gpu_buffer<Result>(stream, 1024 * 10);
    GpuVectors queries(stream, many);
    double least = 1;  // the smallest recall of a round, from 1024 of the queries
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            queries = GpuVectors(stream, benchmark_queries(many, seed));
            baseline::search(stream, {queries.view().values.first(1024), queries.view().squares.first(1024)}, vectors.view(), 10, exact);
            stream.sync();
        },
        [&] { simple->search(stream, queries.view(), want), stream.sync(); }, [&] { index->search(stream, queries.view(), got), stream.sync(); },
        [&] {
            auto results = tira::to_host(stream, got);
            results.resize(1024 * 10);
            least = std::min(least, recall(results, tira::to_host(stream, exact), 10));
            return least >= 0.95;
        },
        5, 468);
    std::println("the index needed {:.1f} s, and the recall@10 is at least {:.3f}", seconds, least);
    if (seconds > 20) std::println("the index needs too much time");
    return tira::report("task8 make_index, a million vectors", t, 20.0) && seconds <= 20;  // provisional
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_nearest},
                             {"task2", bench_k_best},
                             {"task3", bench_centroids},
                             {"task4", bench_lists},
                             {"task5", bench_codes},
                             {"task6", bench_graph},
                             {"task7", bench_edges},
                             {"task8", bench_index}}}
        .run(argc, argv);
}
