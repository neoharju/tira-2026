// Week 46: the vectors, and the data structures for the search: lists, codes and a graph (you don't need to change this file).
#pragma once
#include <cstdint>
#include <cuda/buffer>
#include <cuda/std/span>
#include <cuda/stream>
#include <vector>

namespace w46 {

using cuda::std::span;

// ---------------------------------------------------------------- Vectors

inline constexpr int dimensions = 128;

// A vector with 128 whole numbers from 0 to 255. Each word has four of them, and the first one is in its lowest 8 bits.
struct alignas(16) Vector {
    std::uint32_t words[dimensions / 4];
};

// Vectors in the memory of the GPU. squares[v] is the sum of the squares of the 128 numbers of vector v. This struct is small,
// so a kernel gets a copy of it.
struct Vectors {
    span<const Vector> values;
    span<const std::uint32_t> squares;
    [[nodiscard]] __host__ __device__ const Vector& operator[](std::uint32_t v) const { return values[v]; }
    [[nodiscard]] __host__ __device__ std::uint32_t size() const { return static_cast<std::uint32_t>(values.size()); }
};

// A result of a search is one number with 64 bits: the squared distance is in the upper half, and the number (id) of the vector
// in the lower half. So the better one of two results is the smaller number, and with equal distances, it's the smaller id.
using Result = std::uint64_t;
[[nodiscard]] __host__ __device__ constexpr Result result(std::uint32_t distance, std::uint32_t id) { return Result{distance} << 32 | id; }
[[nodiscard]] __host__ __device__ constexpr std::uint32_t distance_of(Result r) { return static_cast<std::uint32_t>(r >> 32); }
[[nodiscard]] __host__ __device__ constexpr std::uint32_t id_of(Result r) { return static_cast<std::uint32_t>(r); }

inline constexpr std::uint32_t none = 0xffffffff;       // no vector
inline constexpr Result no_result = 0xffffffffffffffff;  // worse than all results

// ------------------------------------------------- Lists, codes and a graph

// Lists of vectors that are near each other. Each list has a number of whole groups, and a group has 32 vectors: the list c has
// the groups first[c] to first[c + 1] - 1, and the group g has the vectors 32 * g to 32 * g + 31. ids[v] is the number that the
// vector had before. The last group of a list can have empty places at its end. Their id is `none`, their numbers are 0, and
// their square is 2^30. So if we calculate a distance to an empty place, it's always too large — note however that
// result(1u << 30, none) < no_result, so initialize bounds to result(1u << 30, 0) (or skip id == none / dist >= (1u << 30))
// when probed lists may hold fewer than k real vectors.
struct Lists {
    Vectors centroids;                 // one for each list
    span<const std::uint32_t> first;   // one more than there are lists
    Vectors vectors;                   // in the order of the lists
    span<const std::uint32_t> ids;
};

// Product codes (week 23): a vector is cut into 16 parts with 8 numbers, and each part is replaced by the nearest one of 256
// centroids. book[p * 256 + c] has the 8 numbers of the centroid c for part p, the first number in the lowest 8 bits. The code
// of a vector has 16 bytes, one for each part. squares[v] belongs to the vector that the code stands for.
inline constexpr int parts = 16, part_centroids = 256;
struct alignas(16) Code {
    std::uint8_t part[parts];
};
struct Codes {
    span<const std::uint64_t> book;
    span<const Code> codes;
    span<const std::uint32_t> squares;
};

// In the graph, each vector has edges to 32 others: graph[v * 32] to graph[v * 32 + 31].
inline constexpr int degree = 32;
// The graph is made from the 64 nearest neighbours of each vector.
inline constexpr int near_degree = 64;

// ------------------------------------------- The memory for them on the GPU

struct GpuVectors {
    cuda::device_buffer<Vector> values;
    cuda::device_buffer<std::uint32_t> squares;
    GpuVectors(cuda::stream_ref stream, const std::vector<Vector>& vectors);
    GpuVectors(cuda::stream_ref stream, std::size_t size);  // without values
    [[nodiscard]] Vectors view() const { return {values, squares}; }
};

struct GpuLists {
    GpuVectors centroids, vectors;
    cuda::device_buffer<std::uint32_t> first, ids;
    [[nodiscard]] Lists view() const { return {centroids.view(), first, vectors.view(), ids}; }
};

struct GpuCodes {
    cuda::device_buffer<std::uint64_t> book;
    cuda::device_buffer<Code> codes;
    cuda::device_buffer<std::uint32_t> squares;
    [[nodiscard]] Codes view() const { return {book, codes, squares}; }
};

// Lists for these vectors (index.cu). The centroids come from ten rounds of k-means with at most 2^17 of the vectors.
[[nodiscard]] GpuLists make_lists(cuda::stream_ref stream, Vectors vectors, int lists);

// Codes for these vectors (index.cu). The codebook comes from k-means with at most 2^15 of the vectors, on the host.
[[nodiscard]] GpuCodes make_codes(cuda::stream_ref stream, Vectors vectors);

// The 64 nearest neighbours of each vector, nearest first, or most of them: it only looks into the 16 lists that are nearest to
// the list of the vector (index.cu). There have to be more than 64 vectors.
[[nodiscard]] cuda::device_buffer<std::uint32_t> make_neighbours(cuda::stream_ref stream, Vectors vectors, int lists);

// --------------------------------------------------- Vectors on the host

// Vectors like SIFT: 1000 clusters of different sizes and shapes, as in week 24.
[[nodiscard]] std::vector<Vector> sift_like(std::size_t n, std::uint64_t seed);

// Vectors with random numbers from 0 to range - 1.
[[nodiscard]] std::vector<Vector> random_vectors(std::size_t n, unsigned range, std::uint64_t seed);

// The codebook for the product codes, from k-means with these vectors.
[[nodiscard]] std::vector<std::uint64_t> codebook(const std::vector<Vector>& vectors);

// The first n vectors of SIFT1M, if the file data/sift/sift_base.fvecs exists (see tools/download_sift.sh), and otherwise
// vectors like SIFT.
[[nodiscard]] std::vector<Vector> benchmark_vectors(std::size_t n);

// Queries for these vectors. With SIFT1M, each one is a random vector of data/sift/sift_query.fvecs whose numbers change a little.
[[nodiscard]] std::vector<Vector> benchmark_queries(std::size_t n, std::uint64_t seed);

// The k best results for each query, on all cores of the host. If there are fewer than k vectors, no_result follows.
[[nodiscard]] std::vector<Result> exact_search(const std::vector<Vector>& queries, const std::vector<Vector>& vectors, int k);

// recall@k: the share of the exact k nearest neighbours that are among the k results of the search.
[[nodiscard]] double recall(const std::vector<Result>& results, const std::vector<Result>& exact, int k);

}  // namespace w46
