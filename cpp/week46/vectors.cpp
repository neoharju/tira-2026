#include "vectors.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <fstream>
#include <numbers>
#include <random>
#include <string>

#include "gpu.hpp"

namespace w46 {

namespace {

// The same random numbers with every compiler and standard library.
double unit(std::mt19937_64& rng) { return static_cast<double>(rng() >> 11) * 0x1.0p-53; }

struct Normal {
    bool ready = false;
    double spare = 0;
    double operator()(std::mt19937_64& rng) {
        if (ready) {
            ready = false;
            return spare;
        }
        const double r = std::sqrt(-2 * std::log(1 - unit(rng))), angle = 2 * std::numbers::pi * unit(rng);
        spare = r * std::sin(angle);
        ready = true;
        return r * std::cos(angle);
    }
};

std::vector<std::uint32_t> squares_of(const std::vector<Vector>& vectors) {
    std::vector<std::uint32_t> squares(vectors.size());
#pragma omp parallel for
    for (std::size_t v = 0; v < vectors.size(); ++v) {
        std::uint8_t x[dimensions];
        std::memcpy(x, &vectors[v], sizeof x);
        std::uint32_t sum = 0;
        for (const std::uint8_t a : x) sum += std::uint32_t{a} * a;
        squares[v] = sum;
    }
    return squares;
}

std::uint32_t distance(const Vector& a, const Vector& b) {
    std::uint8_t x[dimensions], y[dimensions];
    std::memcpy(x, &a, sizeof x);
    std::memcpy(y, &b, sizeof y);
    std::uint32_t sum = 0;
    for (int d = 0; d < dimensions; ++d) {
        const int difference = x[d] - y[d];
        sum += static_cast<std::uint32_t>(difference * difference);
    }
    return sum;
}

// The clusters of week 23: 40 groups of 25 clusters, with 16 directions for each cluster.
struct Clusters {
    static constexpr std::size_t groups = 40, per_group = 25, count = groups * per_group, directions = 16;
    std::vector<double> center, basis, cumulative;
    double total = 0;

    Clusters() : center(count * dimensions), basis(count * directions * dimensions), cumulative(count) {
        std::mt19937_64 rng(23);
        Normal normal;
        std::vector<double> group(dimensions);
        for (std::size_t g = 0; g < groups; ++g) {
            for (double& v : group) v = std::exp(2.8 + normal(rng)) - 12;
            for (std::size_t c = g * per_group; c < (g + 1) * per_group; ++c)
                for (std::size_t d = 0; d < dimensions; ++d) center[c * dimensions + d] = group[d] + 5 * normal(rng);
        }
        for (std::size_t b = 0; b < count * directions; ++b) {
            double* u = basis.data() + b * dimensions;
            double norm = 0;
            for (std::size_t d = 0; d < dimensions; ++d) u[d] = normal(rng);
            for (std::size_t d = 0; d < dimensions; ++d) norm += u[d] * u[d];
            for (std::size_t d = 0; d < dimensions; ++d) u[d] /= std::sqrt(norm);
        }
        for (double& c : cumulative) c = total += std::pow(1 - unit(rng), -1 / 1.5);
    }
};

// Reads the first n vectors of an .fvecs file, or nothing if this isn't possible.
std::vector<Vector> read_fvecs(const std::string& path, std::size_t n) {
    std::ifstream in(path, std::ios::binary);
    if (!in) return {};
    std::vector<Vector> vectors(n);
    for (Vector& v : vectors) {
        std::int32_t size = 0;
        float row[dimensions];
        std::uint8_t x[dimensions];
        if (!in.read(reinterpret_cast<char*>(&size), sizeof size) || size != dimensions) return {};
        if (!in.read(reinterpret_cast<char*>(row), sizeof row)) return {};
        for (int d = 0; d < dimensions; ++d) {
            if (!std::isfinite(row[d])) return {};
            x[d] = static_cast<std::uint8_t>(std::clamp(std::round(row[d]), 0.0f, 255.0f));
        }
        std::memcpy(&v, x, sizeof x);
    }
    return vectors;
}

}  // namespace

GpuVectors::GpuVectors(cuda::stream_ref stream, const std::vector<Vector>& vectors)
    : values(tira::to_gpu(stream, vectors)), squares(tira::to_gpu(stream, squares_of(vectors))) {}

GpuVectors::GpuVectors(cuda::stream_ref stream, std::size_t size)
    : values(tira::gpu_buffer<Vector>(stream, size)), squares(tira::gpu_buffer<std::uint32_t>(stream, size)) {}

std::vector<Vector> sift_like(std::size_t n, std::uint64_t seed) {
    static const Clusters clusters;
    constexpr std::size_t piece = 4096;  // each piece has its own random numbers, so the cores can work on different ones
    std::vector<Vector> vectors(n);
#pragma omp parallel for schedule(dynamic)
    for (std::size_t begin = 0; begin < n; begin += piece) {
        std::mt19937_64 rng(seed * 1'000'003 + begin / piece);
        Normal normal;
        double v[dimensions];
        std::uint8_t x[dimensions];
        for (std::size_t i = begin; i < std::min(begin + piece, n); ++i) {
            const auto c = static_cast<std::size_t>(std::ranges::upper_bound(clusters.cumulative, unit(rng) * clusters.total) - clusters.cumulative.begin());
            std::copy_n(clusters.center.data() + c * dimensions, dimensions, v);
            for (std::size_t k = 0; k < Clusters::directions; ++k) {
                const double z = normal(rng) * 44 * std::pow(0.9, static_cast<double>(k));
                const double* u = clusters.basis.data() + (c * Clusters::directions + k) * dimensions;
                for (std::size_t d = 0; d < dimensions; ++d) v[d] += z * u[d];
            }
            for (std::size_t d = 0; d < dimensions; ++d) x[d] = static_cast<std::uint8_t>(std::clamp(std::round(v[d] + 6 * normal(rng)), 0.0, 255.0));
            std::memcpy(&vectors[i], x, sizeof x);
        }
    }
    return vectors;
}

std::vector<Vector> random_vectors(std::size_t n, unsigned range, std::uint64_t seed) {
    std::mt19937_64 rng(seed);
    std::vector<Vector> vectors(n);
    for (Vector& v : vectors) {
        std::uint8_t x[dimensions];
        for (std::uint8_t& a : x) a = static_cast<std::uint8_t>(rng() % range);
        std::memcpy(&v, x, sizeof x);
    }
    return vectors;
}

std::vector<std::uint64_t> codebook(const std::vector<Vector>& vectors) {
    const std::size_t n = vectors.size();
    std::vector<std::uint64_t> book(parts * part_centroids);
#pragma omp parallel for
    for (std::size_t p = 0; p < parts; ++p) {  // for each part, eight rounds of k-means
        std::vector<std::uint8_t> x(n * 8), centroid(part_centroids * 8);
        for (std::size_t i = 0; i < n; ++i) std::memcpy(&x[i * 8], &vectors[i].words[p * 2], 8);
        for (std::size_t c = 0; c < part_centroids; ++c) std::memcpy(&centroid[c * 8], &x[(c * 127 + 5) % n * 8], 8);
        for (int round = 0; round < 8; ++round) {
            std::vector<std::uint32_t> sum(part_centroids * 8), size(part_centroids);
            for (std::size_t i = 0; i < n; ++i) {
                int least = 1 << 30;
                std::size_t nearest = 0;
                for (std::size_t c = 0; c < part_centroids; ++c) {
                    int square = 0;
                    for (std::size_t d = 0; d < 8; ++d) square += (x[i * 8 + d] - centroid[c * 8 + d]) * (x[i * 8 + d] - centroid[c * 8 + d]);
                    if (square < least) least = square, nearest = c;
                }
                ++size[nearest];
                for (std::size_t d = 0; d < 8; ++d) sum[nearest * 8 + d] += x[i * 8 + d];
            }
            for (std::size_t c = 0; c < part_centroids; ++c)
                for (std::size_t d = 0; d < 8 && size[c] > 0; ++d) centroid[c * 8 + d] = static_cast<std::uint8_t>((sum[c * 8 + d] + size[c] / 2) / size[c]);
        }
        std::memcpy(&book[p * part_centroids], centroid.data(), centroid.size());
    }
    return book;
}

std::vector<Vector> benchmark_vectors(std::size_t n) {
    auto vectors = read_fvecs("data/sift/sift_base.fvecs", n);
    return vectors.empty() ? sift_like(n, 1) : vectors;
}

std::vector<Vector> benchmark_queries(std::size_t n, std::uint64_t seed) {
    static const auto all = read_fvecs("data/sift/sift_base.fvecs", 1).empty() ? std::vector<Vector>{} : read_fvecs("data/sift/sift_query.fvecs", 10'000);
    if (all.empty()) return sift_like(n, seed);
    std::mt19937_64 rng(seed);
    std::vector<Vector> queries(n);
    for (Vector& q : queries) {
        std::uint8_t x[dimensions];
        std::memcpy(x, &all[rng() % all.size()], sizeof x);
        for (std::uint8_t& a : x) a = static_cast<std::uint8_t>(std::clamp(a + static_cast<int>(rng() % 3) - 1, 0, 255));
        std::memcpy(&q, x, sizeof x);
    }
    return queries;
}

std::vector<Result> exact_search(const std::vector<Vector>& queries, const std::vector<Vector>& vectors, int k) {
    const auto n = static_cast<std::size_t>(k);
    std::vector<Result> results(queries.size() * n, no_result);
#pragma omp parallel for schedule(dynamic)
    for (std::size_t q = 0; q < queries.size(); ++q) {
        const auto best = results.begin() + static_cast<std::ptrdiff_t>(q * n);  // a heap, and the worst result is at the top
        for (std::size_t v = 0; v < vectors.size(); ++v) {
            const Result r = result(distance(queries[q], vectors[v]), static_cast<std::uint32_t>(v));
            if (r >= *best) continue;
            std::pop_heap(best, best + k);
            best[k - 1] = r;
            std::push_heap(best, best + k);
        }
        std::sort_heap(best, best + k);
    }
    return results;
}

double recall(const std::vector<Result>& results, const std::vector<Result>& exact, int k) {
    const auto n = static_cast<std::size_t>(k);
    std::size_t found = 0;
    for (std::size_t i = 0; i < exact.size(); ++i) {
        const auto first = results.begin() + static_cast<std::ptrdiff_t>(i / n * n);  // the results for the same query
        found += std::any_of(first, first + k, [&](Result r) { return id_of(r) == id_of(exact[i]); });
    }
    return static_cast<double>(found) / static_cast<double>(exact.size());
}

}  // namespace w46
