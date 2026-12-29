// The lists, the codes and the nearest neighbours for the tests and the benchmarks. This code is given. It uses the simple
// versions of the tasks, so it isn't fast.
#include <algorithm>
#include <cub/device/device_radix_sort.cuh>
#include <cub/device/device_scan.cuh>
#include <cuda/atomic>
#include <cuda/launch>
#include <stdexcept>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w46 {

namespace {

constexpr auto relaxed = cuda::std::memory_order_relaxed;

void check(cudaError_t error) {
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

template <class Kernel, class... Args>
void for_each(cuda::stream_ref stream, std::size_t threads, Kernel kernel, Args&&... args) {
    if (threads == 0) return;
    cuda::launch(stream, cuda::distribute<256>(threads), kernel, args...);
}

// Takes every step-th vector.
__global__ void sample_kernel(Vectors vectors, std::uint32_t step, span<Vector> values, span<std::uint32_t> squares) {
    const auto i = static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::grid));
    if (i < values.size()) values[i] = vectors[i * step], squares[i] = vectors.squares[i * step];
}

__global__ void squares_kernel(span<const Vector> values, span<std::uint32_t> squares) {
    const std::size_t v = cuda::gpu_thread.rank(cuda::grid);
    if (v >= values.size()) return;
    std::uint32_t sum = 0;
    for (const std::uint32_t word : values[v].words)
        for (int shift = 0; shift < 32; shift += 8) sum += (word >> shift & 255) * (word >> shift & 255);
    squares[v] = sum;
}

__global__ void ids_kernel(span<const Result> results, span<std::uint32_t> ids, span<std::uint32_t> numbers) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i < ids.size()) ids[i] = id_of(results[i]);
    if (i < numbers.size()) numbers[i] = static_cast<std::uint32_t>(i);
}

__global__ void groups_kernel(span<const std::uint32_t> sizes, span<std::uint32_t> groups) {
    const std::size_t c = cuda::gpu_thread.rank(cuda::grid);
    if (c < groups.size()) groups[c] = c < sizes.size() ? (sizes[c] + 31) / 32 : 0;
}

__global__ void empty_kernel(span<Vector> values, span<std::uint32_t> squares, span<std::uint32_t> ids) {
    const std::size_t v = cuda::gpu_thread.rank(cuda::grid);
    if (v < ids.size()) values[v] = {}, squares[v] = 1u << 30, ids[v] = none;
}

// The vector order[i] is the vector number i in the order of the lists, and it goes to the list sorted[i].
__global__ void fill_kernel(Vectors vectors, span<const std::uint32_t> sorted, span<const std::uint32_t> order, span<const std::uint32_t> begin, span<const std::uint32_t> first, span<Vector> values,
                            span<std::uint32_t> squares, span<std::uint32_t> ids) {
    const auto i = static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::grid));
    if (i >= order.size()) return;
    const std::uint32_t place = first[sorted[i]] * 32 + (i - begin[sorted[i]]);
    values[place] = vectors[order[i]], squares[place] = vectors.squares[order[i]], ids[place] = order[i];
}

// One thread for each part of each vector looks for the nearest centroid of this part.
__global__ void encode_kernel(Vectors vectors, span<const std::uint64_t> book, span<Code> codes, span<std::uint32_t> squares) {
    const auto i = static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::grid)), v = i / parts, part = i % parts;
    if (v >= codes.size()) return;
    int least = 1 << 30, nearest = 0, square = 0;
    for (int c = 0; c < part_centroids; ++c) {
        const std::uint64_t centroid = book[part * part_centroids + c];
        int sum = 0, own = 0;
        for (int d = 0; d < 8; ++d) {
            const int x = static_cast<int>(vectors[v].words[part * 2 + d / 4] >> (d % 4 * 8) & 255), y = static_cast<int>(centroid >> (d * 8) & 255);
            sum += (x - y) * (x - y), own += y * y;
        }
        if (sum < least) least = sum, nearest = c, square = own;
    }
    codes[v].part[part] = static_cast<std::uint8_t>(nearest);
    cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>{squares[v]}.fetch_add(static_cast<std::uint32_t>(square), relaxed);
}

// The lists that are nearest to the list of each vector.
__global__ void probes_kernel(span<const std::uint32_t> list, span<const Result> near_lists, std::uint32_t each, span<std::uint32_t> probes) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i < probes.size()) probes[i] = id_of(near_lists[list[i / each] * each + i % each]);
}

// Writes the first 64 results that aren't the vector itself. If there are too few, other vectors fill the places.
__global__ void neighbours_kernel(span<const Result> best, std::uint32_t begin, std::uint32_t vectors, span<std::uint32_t> near) {
    const auto i = static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::grid)), v = begin + i;
    if (i >= best.size() / (near_degree + 1)) return;
    std::uint32_t* out = &near[v * std::size_t{near_degree}];
    int count = 0;
    for (std::uint32_t j = 0; j <= near_degree && count < near_degree; ++j) {
        const Result r = best[i * (near_degree + 1) + j];
        if (r != no_result && id_of(r) != v) out[count++] = id_of(r);
    }
    for (std::uint32_t w = (v + 1) % vectors; count < near_degree; w = (w + 1) % vectors) {
        bool there = w == v;
        for (int j = 0; j < count; ++j) there |= out[j] == w;
        if (!there) out[count++] = w;
    }
}

}  // namespace

GpuLists make_lists(cuda::stream_ref stream, Vectors vectors, int lists) {
    const std::size_t n = vectors.size(), step = std::max<std::size_t>(1, n >> 17), count = static_cast<std::size_t>(lists);
    GpuVectors sample(stream, n / step / 32 * 32), centroids(stream, count);
    for_each(stream, sample.values.size(), sample_kernel, vectors, static_cast<std::uint32_t>(step), sample.values, sample.squares);
    for_each(stream, count, sample_kernel, sample.view(), static_cast<std::uint32_t>(sample.values.size() / count), centroids.values, centroids.squares);

    auto sizes = tira::gpu_buffer<std::uint32_t>(stream, count);
    const auto assign = [&](Vectors all, span<std::uint32_t> list, span<std::uint32_t> numbers) {
        auto best = tira::gpu_buffer<Result>(stream, all.size());
        for_each(stream, count, squares_kernel, centroids.values, centroids.squares);
        baseline::nearest(stream, all, centroids.view(), best);
        for_each(stream, all.size(), ids_kernel, best, list, numbers);
    };
    {
        auto list = tira::gpu_buffer<std::uint32_t>(stream, sample.values.size());
        for (int round = 0; round < 10; ++round) {
            assign(sample.view(), list, {});
            baseline::move_centroids(stream, sample.view(), list, centroids.values, sizes);
        }
    }

    // The numbers of the vectors in the order of their lists. The sort is stable, so in a list they stay in order.
    auto list = tira::gpu_buffer<std::uint32_t>(stream, n), numbers = tira::gpu_buffer<std::uint32_t>(stream, n);
    auto sorted = tira::gpu_buffer<std::uint32_t>(stream, n), order = tira::gpu_buffer<std::uint32_t>(stream, n);
    assign(vectors, list, numbers);
    check(cub::DeviceRadixSort::SortPairs(list.data(), sorted.data(), numbers.data(), order.data(), n, 0, 32, stream.get()));
    auto unused = tira::gpu_buffer<Vector>(stream, count);
    cuda::copy_bytes(stream, centroids.values, unused);
    baseline::move_centroids(stream, vectors, list, unused, sizes);  // only for the sizes

    auto begin = tira::gpu_buffer<std::uint32_t>(stream, count), groups = tira::gpu_buffer<std::uint32_t>(stream, count + 1), first = tira::gpu_buffer<std::uint32_t>(stream, count + 1);
    check(cub::DeviceScan::ExclusiveSum(sizes.data(), begin.data(), count, stream.get()));
    for_each(stream, count + 1, groups_kernel, sizes, groups);
    check(cub::DeviceScan::ExclusiveSum(groups.data(), first.data(), count + 1, stream.get()));
    const std::size_t places = std::size_t{tira::to_host(stream, first).back()} * 32;
    GpuVectors in_lists(stream, places);
    auto ids = tira::gpu_buffer<std::uint32_t>(stream, places);
    for_each(stream, places, empty_kernel, in_lists.values, in_lists.squares, ids);
    for_each(stream, n, fill_kernel, vectors, sorted, order, begin, first, in_lists.values, in_lists.squares, ids);
    stream.sync();
    return {std::move(centroids), std::move(in_lists), std::move(first), std::move(ids)};
}

GpuCodes make_codes(cuda::stream_ref stream, Vectors vectors) {
    const std::size_t n = vectors.size(), step = std::max<std::size_t>(1, n >> 15);
    GpuVectors gathered(stream, n / step);
    for_each(stream, gathered.values.size(), sample_kernel, vectors, static_cast<std::uint32_t>(step), gathered.values, gathered.squares);
    const auto book = codebook(tira::to_host(stream, gathered.values));
    GpuCodes made{tira::to_gpu(stream, book), tira::gpu_buffer<Code>(stream, n), tira::gpu_buffer<std::uint32_t>(stream, n)};
    cuda::fill_bytes(stream, made.squares, 0);
    for_each(stream, n * parts, encode_kernel, vectors, made.book, made.codes, made.squares);
    stream.sync();
    return made;
}

cuda::device_buffer<std::uint32_t> make_neighbours(cuda::stream_ref stream, Vectors vectors, int lists) {
    const std::uint32_t n = vectors.size(), each = static_cast<std::uint32_t>(std::min(lists, 16)), batch = 1u << 15, k = near_degree + 1;
    const GpuLists made = make_lists(stream, vectors, lists);
    const Lists view = made.view();
    auto near_lists = tira::gpu_buffer<Result>(stream, std::size_t{each} * static_cast<std::size_t>(lists)), own = tira::gpu_buffer<Result>(stream, n);
    auto list = tira::gpu_buffer<std::uint32_t>(stream, n), near = tira::gpu_buffer<std::uint32_t>(stream, std::size_t{n} * near_degree);
    baseline::search(stream, view.centroids, view.centroids, static_cast<int>(each), near_lists);
    baseline::nearest(stream, vectors, view.centroids, own);
    for_each(stream, n, ids_kernel, own, list, span<std::uint32_t>{});
    for (std::uint32_t begin = 0; begin < n; begin += batch) {
        const std::uint32_t many = std::min(batch, n - begin);
        auto probes = tira::gpu_buffer<std::uint32_t>(stream, std::size_t{many} * each);
        auto best = tira::gpu_buffer<Result>(stream, std::size_t{many} * k);
        for_each(stream, probes.size(), probes_kernel, span<const std::uint32_t>(list).subspan(begin, many), near_lists, each, probes);
        baseline::search_lists(stream, {vectors.values.subspan(begin, many), vectors.squares.subspan(begin, many)}, view, probes, static_cast<int>(k), best);
        for_each(stream, many, neighbours_kernel, best, begin, n, near);
    }
    stream.sync();
    return near;
}

}  // namespace w46
