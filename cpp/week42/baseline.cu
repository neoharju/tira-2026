// The simple versions of the tasks 2, 3, 5 and 7, and the scan of the library CUB.
#include <cub/device/device_scan.cuh>
#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/buffer>
#include <cuda/launch>
#include <stdexcept>

#include "tasks.hpp"

namespace w42::baseline {

namespace {

// Each thread loads one element and stores it at its new place.
__global__ void transpose_kernel(span<const std::uint32_t> in, int width, int height, span<std::uint32_t> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= in.size()) return;
    const auto w = static_cast<std::size_t>(width), h = static_cast<std::size_t>(height);
    const std::size_t x = i % w, y = i / w;
    out[x * h + y] = in[i];
}

// Each thread adds its value to the only sum.
__global__ void sum_kernel(span<const std::uint32_t> values, std::uint64_t* sum) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= values.size()) return;
    cuda::atomic_ref<std::uint64_t, cuda::thread_scope_device>{*sum}.fetch_add(values[i], cuda::std::memory_order_relaxed);
}

// After the round with the distance d, each place has the sum of 2 * d values (or of all values up to it).
__global__ void add_kernel(span<const std::uint32_t> in, std::size_t d, span<std::uint32_t> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i < in.size()) out[i] = i >= d ? in[i - d] + in[i] : in[i];
}

// The first step: 0, in[0], in[1], ...
__global__ void shift_kernel(span<const std::uint32_t> in, span<std::uint32_t> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i < in.size()) out[i] = i > 0 ? in[i - 1] : 0;
}

__global__ void flags_kernel(span<const std::uint32_t> in, std::uint32_t limit, span<std::uint32_t> flags) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i < in.size()) flags[i] = in[i] < limit;
}

__global__ void write_kernel(span<const std::uint32_t> in, std::uint32_t limit, span<const std::uint32_t> places, span<std::uint32_t> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i < in.size() && in[i] < limit) out[places[i]] = in[i];
}

}  // namespace

void transpose(cuda::stream_ref stream, span<const std::uint32_t> in, int width, int height, span<std::uint32_t> out) {
    if (width <= 0 || height <= 0 || in.empty()) return;
    cuda::launch(stream, cuda::distribute<256>(in.size()), transpose_kernel, in, width, height, out);
}

std::uint64_t sum(cuda::stream_ref stream, span<const std::uint32_t> values) {
    if (values.empty()) return 0;
    auto result = cuda::make_device_buffer<std::uint64_t>(stream, stream.device(), 1, std::uint64_t{0});
    cuda::launch(stream, cuda::distribute<256>(values.size()), sum_kernel, values, result.data());
    std::uint64_t answer = 0;
    cuda::copy_bytes(stream, result, span<std::uint64_t>(&answer, 1));
    stream.sync();
    return answer;
}

void scan(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out) {
    if (in.empty()) return;
    const auto config = cuda::distribute<256>(in.size());
    auto memory = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), in.size(), cuda::no_init);
    span<std::uint32_t> now = out, next = memory;
    cuda::launch(stream, config, shift_kernel, in, now);
    for (std::size_t d = 1; d < in.size(); d *= 2) {
        cuda::launch(stream, config, add_kernel, now, d, next);
        cuda::std::swap(now, next);
    }
    if (now.data() != out.data()) cuda::copy_bytes(stream, now, out);
}

void library_scan(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out) {
    if (in.empty()) return;
    const cudaError_t error = cub::DeviceScan::ExclusiveSum(in.data(), out.data(), in.size(), stream);
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

// Three kernels: a 1 for each value that stays, then the scan of these numbers, and then each value goes to its place.
std::size_t filter(cuda::stream_ref stream, span<const std::uint32_t> in, std::uint32_t limit, span<std::uint32_t> out) {
    if (in.empty()) return 0;
    const auto config = cuda::distribute<256>(in.size());
    auto flags = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), in.size(), cuda::no_init);
    auto places = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), in.size(), cuda::no_init);
    cuda::launch(stream, config, flags_kernel, in, limit, flags);
    library_scan(stream, flags, places);
    cuda::launch(stream, config, write_kernel, in, limit, places, out);
    std::uint32_t last_flag = 0, last_place = 0;
    cuda::copy_bytes(stream, flags.last(1), span<std::uint32_t>(&last_flag, 1));
    cuda::copy_bytes(stream, places.last(1), span<std::uint32_t>(&last_place, 1));
    stream.sync();
    return std::size_t{last_place} + last_flag;
}

}  // namespace w42::baseline
