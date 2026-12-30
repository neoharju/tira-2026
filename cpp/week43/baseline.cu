// The simple versions of the tasks 1, 2, 3, 5, 7 and 8, and the radix sort of the library CUB.
#include <cub/device/device_radix_sort.cuh>
#include <cub/device/device_run_length_encode.cuh>
#include <cub/device/device_scan.cuh>
#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/buffer>
#include <cuda/launch>
#include <stdexcept>

#include "tasks.hpp"

namespace w43::baseline {

namespace {

void check(cudaError_t error) {
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

// Each thread adds the four bytes of its key to the histograms.
__global__ void histograms_kernel(span<const std::uint32_t> keys, span<std::uint32_t> counts) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= keys.size()) return;
    for (int d = 0; d < 4; ++d)
        cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>{counts[256 * d + (keys[i] >> 8 * d & 255)]}.fetch_add(1, cuda::std::memory_order_relaxed);
}

// A 1 for each key whose bit is 0.
__global__ void zeros_kernel(span<const std::uint32_t> keys, int bit, span<std::uint32_t> zeros) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i < keys.size()) zeros[i] = ~keys[i] >> bit & 1;
}

// The keys with a 0 go to the front, and the others behind them. places[i] is the number of keys with a 0 before key i.
__global__ void split_kernel(span<const std::uint32_t> keys, span<const std::uint32_t> places, span<const std::uint32_t> zeros, span<std::uint32_t> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= keys.size()) return;
    const std::size_t all_zeros = std::size_t{places.back()} + zeros.back();
    out[zeros[i] ? places[i] : all_zeros + i - places[i]] = keys[i];
}

// A tile has 16 keys for each of 256 threads. For each bit, the keys with a 0 go to the front of the tile.
__global__ void tiles_kernel(span<const std::uint32_t> in, int shift, span<std::uint32_t> out) {
    constexpr int threads = 256, per_thread = tile_size / threads;
    __shared__ std::uint32_t copy[2][tile_size];
    __shared__ int sums[2][threads];
    const int t = cuda::gpu_thread.rank(cuda::block);
    const std::size_t first = static_cast<std::size_t>(cuda::block.rank(cuda::grid)) * tile_size;
    const int n = static_cast<int>(cuda::std::min<std::size_t>(tile_size, in.size() - first));
    for (int i = t; i < n; i += threads) copy[0][i] = in[first + i];
    const int from = cuda::std::min(t * per_thread, n), to = cuda::std::min(from + per_thread, n);
    for (int bit = 0; bit < 8; ++bit) {
        const std::uint32_t* now = copy[bit % 2];
        std::uint32_t* next = copy[1 - bit % 2];
        __syncthreads();
        int zeros = 0;
        for (int i = from; i < to; ++i) zeros += ~now[i] >> (shift + bit) & 1;
        // The scan of these numbers, in 8 rounds.
        sums[0][t] = zeros;
        for (int round = 0; round < 8; ++round) {
            __syncthreads();
            const int left = t - (1 << round);
            sums[1 - round % 2][t] = sums[round % 2][t] + (left >= 0 ? sums[round % 2][left] : 0);
        }
        __syncthreads();
        int before = sums[0][t] - zeros;
        const int all_zeros = sums[0][threads - 1];
        for (int i = from; i < to; ++i) {
            if (now[i] >> (shift + bit) & 1) next[all_zeros + i - before] = now[i];
            else next[before++] = now[i];
        }
        __syncthreads();
    }
    for (int i = t; i < n; i += threads) out[first + i] = copy[0][i];
}

// The number of items at the beginning of `items` whose key is smaller than `key` (or not larger, if with_equal is true).
__device__ std::size_t count_before(span<const Item> items, std::uint32_t key, bool with_equal) {
    std::size_t from = 0, to = items.size();
    while (from < to) {
        const std::size_t middle = from + (to - from) / 2;
        if (items[middle].key < key || (with_equal && items[middle].key == key)) from = middle + 1;
        else to = middle;
    }
    return from;
}

// The place of an item is its own number plus the number of items from the other array that come before it.
__global__ void merge_kernel(span<const Item> a, span<const Item> b, span<Item> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i < a.size()) {
        out[i + count_before(b, a[i].key, false)] = a[i];
    } else if (i < out.size()) {
        const std::size_t j = i - a.size();
        out[j + count_before(a, b[j].key, true)] = b[j];
    }
}

// A table without buckets: each step of the search is a load at a random place.
__global__ void find_kernel(span<const Slot> table, span<const std::uint32_t> keys, span<std::uint32_t> values) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= keys.size()) return;
    const std::uint32_t key = keys[i];
    std::size_t place = first_bucket(key, table.size());
    while (table[place] != empty && key_of(table[place]) != key) place = next_bucket(place, key, table.size());
    values[i] = table[place] == empty ? not_found : value_of(table[place]);
}

__global__ void pair_kernel(span<const std::uint32_t> keys, span<const std::uint32_t> counts, span<Slot> groups) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i < groups.size()) groups[i] = make_slot(keys[i], counts[i]);
}

auto memory(cuda::stream_ref stream, std::size_t n) { return cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), n, cuda::no_init); }

}  // namespace

void histograms(cuda::stream_ref stream, span<const std::uint32_t> keys, span<std::uint32_t> counts) {
    cuda::fill_bytes(stream, counts, 0);
    if (!keys.empty()) cuda::launch(stream, cuda::distribute<256>(keys.size()), histograms_kernel, keys, counts);
}

void sort_by_digit(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out) {
    if (in.empty()) return;
    const auto config = cuda::distribute<256>(in.size());
    auto zeros = memory(stream, in.size()), places = memory(stream, in.size()), other = memory(stream, in.size());
    span<const std::uint32_t> now = in;
    for (int round = 0; round < 8; ++round) {
        const int bit = 8 * digit + round;
        const span<std::uint32_t> next = round % 2 == 0 ? span<std::uint32_t>(other) : out;
        cuda::launch(stream, config, zeros_kernel, now, bit, zeros);
        check(cub::DeviceScan::ExclusiveSum(zeros.data(), places.data(), in.size(), stream));
        cuda::launch(stream, config, split_kernel, now, places, zeros, next);
        now = next;
    }
}

void sort_tiles(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out) {
    if (in.empty()) return;
    const auto blocks = static_cast<unsigned int>((in.size() + tile_size - 1) / tile_size);
    cuda::launch(stream, cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(blocks)), tiles_kernel, in, 8 * digit, out);
}

void library_sort(cuda::stream_ref stream, span<std::uint32_t> keys, span<std::uint32_t> other) {
    if (keys.empty()) return;
    cub::DoubleBuffer<std::uint32_t> both(keys.data(), other.data());
    check(cub::DeviceRadixSort::SortKeys(both, keys.size(), 0, 32, stream.get()));
    if (both.Current() != keys.data()) cuda::copy_bytes(stream, other, keys);
}

void merge(cuda::stream_ref stream, span<const Item> a, span<const Item> b, span<Item> out) {
    if (!out.empty()) cuda::launch(stream, cuda::distribute<256>(out.size()), merge_kernel, a, b, out);
}

void find_without_buckets(cuda::stream_ref stream, span<const Slot> table, span<const std::uint32_t> keys, span<std::uint32_t> values) {
    if (!keys.empty()) cuda::launch(stream, cuda::distribute<256>(keys.size()), find_kernel, table, keys, values);
}

std::size_t count_groups(cuda::stream_ref stream, span<const std::uint32_t> keys, span<Slot> groups) {
    if (keys.empty()) return 0;
    auto sorted = memory(stream, keys.size());
    check(cub::DeviceRadixSort::SortKeys(keys.data(), sorted.data(), keys.size(), 0, 32, stream.get()));
    const std::size_t cap = std::min(keys.size(), groups.size());
    auto different = memory(stream, cap), counts = memory(stream, cap);
    auto size = cuda::make_device_buffer<std::int64_t>(stream, stream.device(), 1, cuda::no_init);
    check(cub::DeviceRunLengthEncode::Encode(sorted.data(), different.data(), counts.data(), size.data(), static_cast<std::int64_t>(keys.size()), stream));
    std::int64_t n = 0;
    cuda::copy_bytes(stream, size, span<std::int64_t>(&n, 1));
    stream.sync();
    if (n > 0) {
        cuda::launch(stream, cuda::distribute<256>(static_cast<std::size_t>(n)), pair_kernel, different, counts, groups.first(static_cast<std::size_t>(n)));
        stream.sync();
    }
    return static_cast<std::size_t>(n);
}

}  // namespace w43::baseline
