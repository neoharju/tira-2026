#include "kernels.hpp"
#include "gpu.hpp"

#include <algorithm>
#include <cub/device/device_merge.cuh>
#include <cub/device/device_radix_sort.cuh>
#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/launch>
#include <stdexcept>

namespace w48 {

namespace {

void check(cudaError_t error) {
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

// CUB starts its kernels on the current GPU of this thread, and it has to be the GPU of the stream. (cuda::launch does this itself.)
void select_gpu(cuda::stream_ref stream) { check(cudaSetDevice(stream.device().get())); }

__global__ void add_kernel(span<const std::uint32_t> numbers, span<std::uint32_t> sums) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i < numbers.size()) sums[i] += numbers[i];
}

__global__ void heat_kernel(std::size_t width, span<const float> now, span<float> next, std::size_t first, std::size_t last) {
    const std::size_t x = cuda::gpu_thread.index(cuda::grid).x + 1, y = cuda::gpu_thread.index(cuda::grid).y + first;
    if (x + 1 >= width || y >= last) return;
    const std::size_t i = y * width + x;
    next[i] = 0.25f * ((now[i - width] + now[i + width]) + (now[i - 1] + now[i + 1]));
}

constexpr std::size_t tile = 16'384;  // the pixels of a block

// The nearest colour c for a pixel p has the smallest |c|^2 - 2pc, because |p - c|^2 = |p|^2 - 2pc + |c|^2.
__global__ void add_pixels_kernel(span<const std::uint32_t> pixels, span<const std::uint32_t> colours, span<std::uint64_t> sums) {
    __shared__ int4 factors[256];  // -2 red, -2 green, -2 blue, |c|^2
    __shared__ std::uint32_t local_sums[4][256];  // red, green, blue, count (native 32-bit shared atomics)
    const std::uint32_t thread = cuda::gpu_thread.rank(cuda::block), k = static_cast<std::uint32_t>(colours.size());
    if (thread < k) {
        const int red = colours[thread] & 255, green = colours[thread] >> 8 & 255, blue = colours[thread] >> 16 & 255;
        factors[thread] = {-2 * red, -2 * green, -2 * blue, red * red + green * green + blue * blue};
        for (int i = 0; i < 4; ++i) local_sums[i][thread] = 0;
    }
    __syncthreads();
    const std::size_t first = static_cast<std::size_t>(cuda::block.rank(cuda::grid)) * tile, last = cuda::std::min(first + tile, pixels.size());
    for (std::size_t i = first + thread; i < last; i += 256) {
        const int red = pixels[i] & 255, green = pixels[i] >> 8 & 255, blue = pixels[i] >> 16 & 255;
        int best = 1 << 30;
        std::uint32_t nearest = 0;
        for (std::uint32_t c = 0; c < k; ++c) {
            const int4 f = factors[c];
            const int d = f.x * red + f.y * green + f.z * blue + f.w;
            if (d < best) best = d, nearest = c;
        }
        using Atomic = cuda::atomic_ref<std::uint32_t, cuda::thread_scope_block>;
        Atomic{local_sums[0][nearest]}.fetch_add(static_cast<std::uint32_t>(red), cuda::std::memory_order_relaxed);
        Atomic{local_sums[1][nearest]}.fetch_add(static_cast<std::uint32_t>(green), cuda::std::memory_order_relaxed);
        Atomic{local_sums[2][nearest]}.fetch_add(static_cast<std::uint32_t>(blue), cuda::std::memory_order_relaxed);
        Atomic{local_sums[3][nearest]}.fetch_add(1u, cuda::std::memory_order_relaxed);
    }
    __syncthreads();
    if (thread < k) {
        for (int i = 0; i < 4; ++i)
            cuda::atomic_ref<std::uint64_t, cuda::thread_scope_device>{sums[4 * thread + i]}.fetch_add(local_sums[i][thread], cuda::std::memory_order_relaxed);
    }
}

__global__ void new_colours_kernel(span<const std::uint64_t> sums, span<std::uint32_t> colours) {
    const std::size_t c = cuda::gpu_thread.rank(cuda::grid);
    if (c >= colours.size()) return;
    const std::uint64_t count = sums[4 * c + 3];
    if (count == 0) return;
    std::uint32_t colour = 0;
    for (int i = 0; i < 3; ++i) colour |= static_cast<std::uint32_t>((sums[4 * c + i] + count / 2) / count) << 8 * i;
    colours[c] = colour;
}

__global__ void work_kernel(span<float> values, std::size_t first, int rounds) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= values.size()) return;
    const float place = static_cast<float>((first + i) % 1024) / 1024;
    float x = values[i];
    for (int r = 0; r < rounds; ++r) x = 0.5f * x + place;
    values[i] = x;
}

void work(cuda::stream_ref stream, span<float> values, std::size_t first, int rounds) {
    if (!values.empty()) cuda::launch(stream, tira::distribute<256>(values.size()), work_kernel, values, first, rounds);
}

}  // namespace

void short_work(cuda::stream_ref stream, span<float> values, std::size_t first) { work(stream, values, first, 1); }
void long_work(cuda::stream_ref stream, span<float> values, std::size_t first) { work(stream, values, first, 2048); }

std::size_t sort_room(std::size_t n) {
    std::size_t bytes = 0;
    cub::DoubleBuffer<std::uint32_t> keys(nullptr, nullptr);
    if (n > 0) check(cub::DeviceRadixSort::SortKeys(nullptr, bytes, keys, n));
    return bytes;
}

span<std::uint32_t> sort(cuda::stream_ref stream, span<std::uint32_t> keys, span<std::uint32_t> other, span<std::byte> room) {
    if (other.size() != keys.size() || room.size() < sort_room(keys.size())) throw std::length_error("sort: `other` or `room` has the wrong size");
    if (keys.empty()) return keys;
    select_gpu(stream);
    cub::DoubleBuffer<std::uint32_t> both(keys.data(), other.data());
    std::size_t bytes = room.size();
    check(cub::DeviceRadixSort::SortKeys(room.data(), bytes, both, keys.size(), 0, 32, stream.get()));
    return {both.Current(), keys.size()};
}

void merge(cuda::stream_ref stream, span<const std::uint32_t> a, span<const std::uint32_t> b, span<std::uint32_t> merged) {
    if (merged.size() != a.size() + b.size()) throw std::length_error("merge: `merged` has the wrong size");
    if (merged.empty()) return;
    select_gpu(stream);
    check(cub::DeviceMerge::MergeKeys(a.data(), a.size(), b.data(), b.size(), merged.data(), cuda::std::less<>{}, stream));
}

void add(cuda::stream_ref stream, span<const std::uint32_t> numbers, span<std::uint32_t> sums) {
    if (sums.size() != numbers.size()) throw std::length_error("add: two arrays with different sizes");
    if (!numbers.empty()) cuda::launch(stream, tira::distribute<256>(numbers.size()), add_kernel, numbers, sums);
}

void heat_rows(cuda::stream_ref stream, std::size_t width, span<const float> now, span<float> next, std::size_t first, std::size_t last) {
    if (width < 3 || first >= last) return;
    const auto blocks = [](std::size_t n, std::size_t size) { return static_cast<unsigned>((n + size - 1) / size); };
    cuda::launch(stream, cuda::make_config(cuda::block_dims<64, 4>(), cuda::grid_dims(dim3(blocks(width - 2, 64), blocks(last - first, 4)))), heat_kernel, width, now, next, first, last);
}

void add_pixels(cuda::stream_ref stream, span<const std::uint32_t> pixels, span<const std::uint32_t> colours, span<std::uint64_t> sums) {
    if (colours.empty() || colours.size() > 256 || sums.size() != 4 * colours.size()) throw std::length_error("add_pixels: there have to be 1 to 256 colours, and 4 sums for each");
    cuda::fill_bytes(stream, sums, 0);
    if (!pixels.empty())
        cuda::launch(stream, cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(static_cast<unsigned int>((pixels.size() + tile - 1) / tile))), add_pixels_kernel, pixels, colours, sums);
}

void new_colours(cuda::stream_ref stream, span<const std::uint64_t> sums, span<std::uint32_t> colours) {
    if (colours.empty()) return;
    cuda::launch(stream, tira::distribute<256>(colours.size()), new_colours_kernel, sums, colours);
}

}  // namespace w48
