// Tests for week 46. Run one task: ./w46_test --test-case="task1*"
#include <doctest/doctest.h>

#include <algorithm>
#include <cstdint>
#include <cstring>
#include <functional>
#include <map>
#include <numeric>
#include <random>
#include <set>
#include <span>
#include <string>
#include <utility>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w46;

namespace {

using Rng = std::mt19937_64;
using Numbers = std::vector<std::uint32_t>;
using Results = std::vector<Result>;

struct Example {
    std::string name;
    std::vector<Vector> vectors, queries;
};

// Vectors that come nearer and nearer to the queries: vector v has the sum n - v, and the queries have only zeros and a few ones.
std::vector<Vector> nearer_and_nearer(std::size_t n) {
    std::vector<Vector> vectors(n);
    for (std::size_t v = 0; v < n; ++v) {
        std::uint8_t x[dimensions];
        for (std::size_t d = 0; d < dimensions; ++d) x[d] = static_cast<std::uint8_t>((n - v) / dimensions + (d < (n - v) % dimensions));
        std::memcpy(&vectors[v], x, sizeof x);
    }
    return vectors;
}

std::vector<Vector> zeros_and_255(std::size_t n, Rng& rng) {
    std::vector<Vector> vectors(n);
    for (Vector& v : vectors) std::memset(&v, rng() % 2 ? 255 : 0, sizeof v);
    return vectors;
}

std::vector<Example> examples() {
    Rng rng(1);
    std::vector<Example> all;
    all.push_back({"32 vectors", random_vectors(32, 256, 1), random_vectors(32, 256, 2)});
    all.push_back({"the largest distances", zeros_and_255(160, rng), zeros_and_255(64, rng)});
    all.push_back({"vectors with small numbers", random_vectors(tira::checked ? 640 : 5120, 2, 3), random_vectors(96, 2, 4)});
    all.push_back({"equal vectors", std::vector<Vector>(tira::checked ? 1600 : 8000, random_vectors(1, 256, 5)[0]), random_vectors(32, 256, 6)});
    all.push_back({"vectors that come nearer and nearer", nearer_and_nearer(tira::checked ? 2048 : 32'000), random_vectors(288, 2, 7)});
    if (tira::checked) all.push_back({"vectors like SIFT", sift_like(1600, 8), sift_like(64, 9)});
    else all.push_back({"vectors like SIFT", sift_like(40'000, 8), sift_like(544, 9)});
    if (!tira::checked) all.push_back({"300,000 random vectors", random_vectors(300'000, 256, 10), random_vectors(32, 256, 11)});
    return all;
}

// Runs a search for the queries and copies its results to the host.
template <class Search>
Results run(cuda::stream& stream, std::size_t count, Search search) {
    auto best = tira::to_gpu(stream, Results(count, 7));
    search(best);
    return tira::to_host(stream, best);
}

std::uint32_t distance(const Vector& a, const Vector& b) {
    std::uint8_t x[dimensions], y[dimensions];
    std::memcpy(x, &a, sizeof x);
    std::memcpy(y, &b, sizeof y);
    std::uint32_t sum = 0;
    for (int d = 0; d < dimensions; ++d) sum += static_cast<std::uint32_t>((x[d] - y[d]) * (x[d] - y[d]));
    return sum;
}

// Different numbers from 0 to n - 1.
Numbers different(std::size_t many, std::uint32_t n, Rng& rng, std::uint32_t except = none) {
    std::set<std::uint32_t> chosen;
    Numbers list;
    while (list.size() < many) {
        const auto x = static_cast<std::uint32_t>(rng() % n);
        if (x != except && chosen.insert(x).second) list.push_back(x);
    }
    return list;
}

}  // namespace

TEST_CASE("task1: the nearest vector for each query") {
    cuda::stream stream{tira::gpu()};
    for (const auto& [name, vectors, queries] : examples()) {
        CAPTURE(name);
        const GpuVectors base(stream, vectors), asked(stream, queries);
        CHECK((run(stream, queries.size(), [&](span<Result> best) { nearest(stream, asked.view(), base.view(), best); }) == exact_search(queries, vectors, 1)));
    }
}

TEST_CASE("task2: the k best results for each query") {
    cuda::stream stream{tira::gpu()};
    for (const auto& [name, vectors, queries] : examples()) {
        CAPTURE(name);
        const GpuVectors base(stream, vectors), asked(stream, queries);
        for (const int k : {1, 2, 10, 32, 100, 128}) {
            CAPTURE(k);
            if (std::cmp_less(vectors.size(), k) || (tira::checked && k == 100)) continue;
            const auto count = queries.size() * static_cast<std::size_t>(k);
            CHECK((run(stream, count, [&](span<Result> best) { search(stream, asked.view(), base.view(), k, best); }) == exact_search(queries, vectors, k)));
        }
    }
}

TEST_CASE("task3: the new centroids") {
    cuda::stream stream{tira::gpu()};
    Rng rng(3);
    struct Case {
        std::string name;
        std::vector<Vector> vectors;
        std::size_t centroids;
        std::function<std::uint32_t(std::size_t)> nearest;
    };
    const std::size_t n = tira::checked ? 1600 : 200'000;
    std::vector<Case> cases;
    cases.push_back({"one centroid", random_vectors(n, 256, 1), 1, [](std::size_t) { return 0u; }});
    cases.push_back({"one vector for each centroid", random_vectors(320, 256, 2), 320, [](std::size_t v) { return static_cast<std::uint32_t>(319 - v); }});
    cases.push_back({"1000 centroids", random_vectors(n, 256, 3), 1000, [&](std::size_t) { return static_cast<std::uint32_t>(rng() % 1000); }});
    cases.push_back({"most centroids have no vectors", sift_like(n, 4), 5000, [&](std::size_t) { return static_cast<std::uint32_t>(rng() % 50 * 100 + 1); }});
    cases.push_back({"half of the vectors belong to one centroid", sift_like(n, 5), 33, [&](std::size_t) { return static_cast<std::uint32_t>(rng() % 2 ? 7 : rng() % 33); }});
    cases.push_back({"the largest numbers", zeros_and_255(n, rng), 3, [&](std::size_t v) { return static_cast<std::uint32_t>(v % 3); }});
    for (const auto& [name, vectors, count, list_of] : cases) {
        CAPTURE(name);
        Numbers nearest(vectors.size()), sizes(count);
        std::vector<std::uint64_t> sums(count * dimensions);
        const auto old = random_vectors(count, 256, 6);
        auto want = old;
        for (std::size_t v = 0; v < vectors.size(); ++v) {
            nearest[v] = list_of(v);
            ++sizes[nearest[v]];
            std::uint8_t x[dimensions];
            std::memcpy(x, &vectors[v], sizeof x);
            for (std::size_t d = 0; d < dimensions; ++d) sums[nearest[v] * std::size_t{dimensions} + d] += x[d];
        }
        for (std::size_t c = 0; c < count; ++c) {
            if (sizes[c] == 0) continue;
            std::uint8_t x[dimensions];
            for (std::size_t d = 0; d < dimensions; ++d) x[d] = static_cast<std::uint8_t>((2 * sums[c * dimensions + d] + sizes[c]) / (2 * sizes[c]));
            std::memcpy(&want[c], x, sizeof x);
        }
        const GpuVectors base(stream, vectors);
        auto centroids = tira::to_gpu(stream, old);
        auto got_sizes = tira::to_gpu(stream, Numbers(count, 7));
        move_centroids(stream, base.view(), tira::to_gpu(stream, nearest), centroids, got_sizes);
        CHECK((tira::to_host(stream, got_sizes) == sizes));
        const auto got = tira::to_host(stream, centroids);
        CHECK(std::memcmp(got.data(), want.data(), count * sizeof(Vector)) == 0);
    }
}

TEST_CASE("task4: the search in some of the lists") {
    cuda::stream stream{tira::gpu()};
    Rng rng(4);
    for (const auto& [name, vectors, queries] : examples()) {
        CAPTURE(name);
        // The lists of k-means, and lists of random sizes, of which some are empty.
        const GpuVectors base(stream, vectors), asked(stream, queries);
        std::vector<GpuLists> made;
        made.push_back(make_lists(stream, base.view(), 32));
        const std::size_t count = 50;
        std::vector<Numbers> members(count);
        for (std::uint32_t v = 0; v < vectors.size(); ++v) members[rng() % 5 ? rng() % 3 : rng() % (count - 10)].push_back(v);
        Numbers first{0}, ids;
        std::vector<Vector> in_lists;
        for (const Numbers& list : members) {
            for (const std::uint32_t v : list) in_lists.push_back(vectors[v]), ids.push_back(v);
            for (; ids.size() % 32 != 0; ids.push_back(none)) in_lists.push_back({});
            first.push_back(static_cast<std::uint32_t>(ids.size() / 32));
        }
        GpuVectors filled(stream, in_lists);
        Numbers squares = tira::to_host(stream, filled.squares);
        for (std::size_t v = 0; v < ids.size(); ++v)
            if (ids[v] == none) squares[v] = 1u << 30;
        filled.squares = tira::to_gpu(stream, squares);
        made.push_back({GpuVectors(stream, random_vectors(count, 256, 5)), std::move(filled), tira::to_gpu(stream, first), tira::to_gpu(stream, ids)});

        for (const GpuLists& lists : made) {
            const auto starts = tira::to_host(stream, lists.first), numbers = tira::to_host(stream, lists.ids);
            const auto many = static_cast<std::uint32_t>(starts.size() - 1);
            CAPTURE(many);
            for (const auto& [each, k] : {std::pair{1, 10}, {5, 1}, {8, 10}, {20, 100}, {32, 128}}) {
                CAPTURE(each);
                CAPTURE(k);
                if (tira::checked && k > 10 && each == 20) continue;
                Numbers probes;
                Results want;
                for (const Vector& query : queries) {
                    Results all(static_cast<std::size_t>(k), no_result);
                    for (const std::uint32_t list : different(static_cast<std::size_t>(each), many, rng)) {
                        probes.push_back(list);
                        for (std::size_t v = starts[list] * std::size_t{32}; v < starts[list + 1] * std::size_t{32}; ++v)
                            if (numbers[v] != none) all.push_back(result(distance(query, vectors[numbers[v]]), numbers[v]));
                    }
                    std::ranges::partial_sort(all, all.begin() + k);
                    want.insert(want.end(), all.begin(), all.begin() + k);
                }
                CHECK((run(stream, want.size(), [&](span<Result> best) { search_lists(stream, asked.view(), lists.view(), tira::to_gpu(stream, probes), k, best); }) == want));
            }
        }
    }
}

TEST_CASE("task5: the search in product codes") {
    cuda::stream stream{tira::gpu()};
    for (const auto& [name, vectors, queries] : examples()) {
        CAPTURE(name);
        const GpuVectors base(stream, vectors), asked(stream, queries);
        const GpuCodes codes = make_codes(stream, base.view());
        const auto book = tira::to_host(stream, codes.book);
        const auto code = tira::to_host(stream, codes.codes);
        std::vector<Vector> decoded(vectors.size());  // the vectors that the codes stand for
        for (std::size_t v = 0; v < vectors.size(); ++v)
            for (std::size_t p = 0; p < parts; ++p) std::memcpy(&decoded[v].words[p * 2], &book[p * part_centroids + code[v].part[p]], 8);
        for (const int k : {1, 10, 100}) {
            CAPTURE(k);
            if (std::cmp_less(vectors.size(), k)) continue;
            const auto count = queries.size() * static_cast<std::size_t>(k);
            CHECK((run(stream, count, [&](span<Result> best) { search_codes(stream, asked.view(), codes.view(), k, best); }) == exact_search(queries, decoded, k)));
        }
    }
}

namespace {

// The 64 nearest neighbours of each vector.
Numbers exact_neighbours(const std::vector<Vector>& vectors) {
    const Results best = exact_search(vectors, vectors, near_degree + 1);
    Numbers near;
    for (std::uint32_t v = 0; v < vectors.size(); ++v) {
        std::size_t count = 0;
        for (std::size_t i = 0; i <= near_degree && count < near_degree; ++i)
            if (const std::uint32_t w = id_of(best[v * std::size_t{near_degree + 1} + i]); w != v) near.push_back(w), ++count;
    }
    return near;
}

Numbers random_edges(std::uint32_t n, std::size_t each, Rng& rng) {
    Numbers edges;
    for (std::uint32_t v = 0; v < n; ++v) edges.append_range(different(each, n, rng, v));
    return edges;
}

// The graph as tasks.hpp describes it.
Numbers expected_graph(const Numbers& near) {
    const std::size_t n = near.size() / near_degree;
    std::vector<Numbers> best(n), to(n);
#pragma omp parallel for schedule(dynamic, 64)
    for (std::size_t v = 0; v < n; ++v) {
        const std::uint32_t* mine = &near[v * near_degree];
        std::vector<std::pair<int, std::size_t>> order;
        for (std::size_t r = 0; r < near_degree; ++r) {
            int detours = 0;
            for (std::size_t i = 0; i < r; ++i) detours += std::ranges::contains(&near[mine[i] * std::size_t{near_degree}], &near[mine[i] * std::size_t{near_degree} + r], mine[r]);
            order.push_back({detours, r});
        }
        std::ranges::sort(order);
        for (std::size_t i = 0; i < degree; ++i) best[v].push_back(mine[order[i].second]);
    }
    for (std::size_t place = 0; place < degree; ++place)
        for (std::uint32_t w = 0; w < n; ++w) to[best[w][place]].push_back(w);
    Numbers graph;
    for (std::size_t v = 0; v < n; ++v) {
        Numbers all(best[v].begin(), best[v].begin() + degree / 2), edges;
        all.append_range(to[v]);
        all.insert(all.end(), best[v].begin() + degree / 2, best[v].end());
        for (const std::uint32_t w : all)
            if (edges.size() < degree && !std::ranges::contains(edges, w)) edges.push_back(w);
        graph.append_range(edges);
    }
    return graph;
}

// The search as tasks.hpp describes it.
Results expected_walk(const Vector& query, const std::vector<Vector>& vectors, const Numbers& graph, std::span<const std::uint32_t> starts, std::size_t size, std::size_t k) {
    std::map<Result, bool> list;  // true if a vector has been expanded
    const auto visit = [&](std::span<const std::uint32_t> nodes) {
        for (const std::uint32_t v : nodes) list.try_emplace(result(distance(query, vectors[v]), v), false);
        while (list.size() > size) list.erase(std::prev(list.end()));
    };
    visit(starts);
    for (;;) {
        const auto next = std::ranges::find(list, false, &std::pair<const Result, bool>::second);
        if (next == list.end()) break;
        next->second = true;
        visit(std::span(graph).subspan(id_of(next->first) * std::size_t{degree}, degree));
    }
    Results best;
    for (const auto& [r, expanded] : list)
        if (best.size() < k) best.push_back(r);
    return best;
}

}  // namespace

TEST_CASE("task6: the search in a graph") {
    cuda::stream stream{tira::gpu()};
    Rng rng(6);
    struct Case {
        std::string name;
        std::vector<Vector> vectors, queries;
        bool random;
    };
    std::vector<Case> cases;
    cases.push_back({"a graph with random edges", random_vectors(96, 256, 1), random_vectors(32, 256, 2), true});
    cases.push_back({"equal vectors", std::vector<Vector>(320, random_vectors(1, 256, 3)[0]), random_vectors(32, 256, 4), true});
    cases.push_back({"vectors with small numbers", random_vectors(640, 2, 5), random_vectors(64, 2, 6), false});
    if (tira::checked) cases.push_back({"vectors like SIFT", sift_like(1024, 7), sift_like(64, 8), false});
    else {
        cases.push_back({"many random edges", random_vectors(50'000, 256, 7), random_vectors(512, 256, 8), true});
        cases.push_back({"vectors like SIFT", sift_like(12'000, 9), sift_like(3000 / 32 * 32, 10), false});
    }
    for (const auto& [name, vectors, queries, random] : cases) {
        CAPTURE(name);
        const auto n = static_cast<std::uint32_t>(vectors.size());
        const Numbers graph = random ? random_edges(n, degree, rng) : expected_graph(exact_neighbours(vectors));
        Numbers starts;
        for (std::size_t q = 0; q < queries.size(); ++q) starts.append_range(different(32, n, rng));
        const GpuVectors base(stream, vectors), asked(stream, queries);
        const auto on_gpu = tira::to_gpu(stream, graph), first = tira::to_gpu(stream, starts);
        for (const auto& [size, k] : {std::pair{10, 10}, {16, 10}, {32, 1}, {33, 10}, {64, 64}}) {
            CAPTURE(size);
            const auto each = static_cast<std::size_t>(k);
            Results want(queries.size() * each);
#pragma omp parallel for schedule(dynamic)
            for (std::size_t q = 0; q < queries.size(); ++q)
                std::ranges::copy(expected_walk(queries[q], vectors, graph, std::span(starts).subspan(q * 32, 32), static_cast<std::size_t>(size), each), &want[q * each]);
            CHECK((run(stream, want.size(), [&](span<Result> best) { search_graph(stream, asked.view(), base.view(), on_gpu, first, size, k, best); }) == want));
        }
    }
}

TEST_CASE("task7: a graph from the nearest neighbours") {
    cuda::stream stream{tira::gpu()};
    Rng rng(7);
    std::vector<std::pair<std::string, Numbers>> cases;
    cases.emplace_back("96 random vectors", exact_neighbours(random_vectors(96, 256, 1)));
    cases.emplace_back("equal vectors", exact_neighbours(std::vector<Vector>(320, random_vectors(1, 256, 2)[0])));  // everybody has the same neighbours
    cases.emplace_back("random neighbours", random_edges(tira::checked ? 200 : 20'000, near_degree, rng));
    cases.emplace_back("vectors like SIFT", exact_neighbours(sift_like(tira::checked ? 640 : 16'000, 3)));
    if (!tira::checked) cases.emplace_back("vectors with small numbers", exact_neighbours(random_vectors(8000, 3, 4)));
    for (const auto& [name, near] : cases) {
        CAPTURE(name);
        auto graph = tira::to_gpu(stream, Numbers(near.size() / near_degree * degree, 7));
        make_graph(stream, tira::to_gpu(stream, near), graph);
        CHECK((tira::to_host(stream, graph) == expected_graph(near)));
    }
}

TEST_CASE("task8: an index of your choice") {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = tira::checked ? 2048 : 65'536, m = tira::checked ? 64 : 1024;
    std::vector<Example> all;
    all.push_back({"vectors like SIFT", sift_like(n, 1), sift_like(m, 2)});
    all.push_back({"2048 vectors", sift_like(2048, 3), sift_like(64, 4)});
    if (!tira::checked) {
        auto twice = sift_like(n / 2, 5);
        twice.append_range(std::vector(twice));
        all.push_back({"each vector twice", twice, sift_like(m, 6)});
    }
    for (const auto& [name, vectors, queries] : all) {
        CAPTURE(name);
        const GpuVectors base(stream, vectors), asked(stream, queries);
        const auto index = make_index(stream, base.view());
        const Results got = run(stream, queries.size() * 10, [&](span<Result> best) { index->search(stream, asked.view(), best); });
        bool right = true;
        for (std::size_t q = 0; q < queries.size() && right; ++q)
            for (std::size_t i = 0; i < 10 && right; ++i) {
                const Result r = got[q * 10 + i];
                right = id_of(r) < vectors.size() && (i == 0 || r > got[q * 10 + i - 1]) && distance_of(r) == distance(queries[q], vectors[id_of(r)]);
                if (!right) MESSAGE("query " << q << ", result " << i << ": the vector " << id_of(r) << " with the distance " << distance_of(r));
            }
        CHECK(right);
        const Results exact = exact_search(queries, vectors, 10);
        const double found = recall(got, exact, 10);
        // Of two equal vectors, the search can find any.
        std::size_t near = 0;
        for (std::size_t i = 0; i < got.size(); ++i) near += distance_of(got[i]) <= distance_of(exact[i / 10 * 10 + 9]);
        CHECK(std::max(found, static_cast<double>(near) / static_cast<double>(got.size())) >= 0.95);
    }
}
