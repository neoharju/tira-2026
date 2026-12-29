// What does a launch cost, and what does a copy cost? Run it with the preset gpu: ./build/gpu/week41/w41_costs
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cuda/launch>
#include <print>
#include <vector>

#include "gpu.hpp"

namespace {

__global__ void nothing() {}

// Each thread adds up its part of the array. The write stops the compiler from removing the sum.
__global__ void read_all(cuda::std::span<const std::uint64_t> values, cuda::std::span<std::uint64_t> sums) {
    const std::size_t threads = cuda::gpu_thread.count(cuda::grid);
    std::uint64_t sum = 0;
    for (std::size_t i = cuda::gpu_thread.rank(cuda::grid); i < values.size(); i += threads) sum += values[i];
    sums[cuda::gpu_thread.rank(cuda::grid)] = sum;
}

// The median time of several runs, in seconds.
template <class F>
double seconds(int runs, F f) {
    std::vector<double> times;
    for (int r = 0; r < runs; ++r) {
        const auto start = std::chrono::steady_clock::now();
        f();
        times.push_back(std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count());
    }
    std::ranges::nth_element(times, times.begin() + runs / 2);
    return times[static_cast<std::size_t>(runs / 2)];
}

}  // namespace

int main() {
    cuda::stream stream{tira::gpu()};
    const auto one_block = cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(1));
    const auto sync = [&] { stream.sync(); };

    cuda::launch(stream, one_block, nothing);  // the first launch loads the code
    sync();
    const int launches = 1000;
    std::println("start a kernel, don't wait   {:7.1f} us", 1e6 / launches * seconds(9, [&] {
        for (int i = 0; i < launches; ++i) cuda::launch(stream, one_block, nothing);
    }));
    sync();
    std::println("start a kernel and wait      {:7.1f} us", 1e6 * seconds(999, [&] { cuda::launch(stream, one_block, nothing), sync(); }));

    std::vector<std::uint64_t> one(1, 1);
    auto gpu_one = tira::to_gpu(stream, one);
    std::println("copy 8 bytes to the GPU      {:7.1f} us", 1e6 * seconds(999, [&] { cuda::copy_bytes(stream, one, gpu_one), sync(); }));
    std::println("copy 8 bytes to the host     {:7.1f} us", 1e6 * seconds(999, [&] { cuda::copy_bytes(stream, gpu_one, one), sync(); }));

    const std::size_t n = std::size_t{1} << 25;  // 256 MiB
    const double gigabytes = static_cast<double>(8 * n) / 1e9;
    std::vector<std::uint64_t> values(n, 1);
    auto pinned = cuda::make_pinned_buffer<std::uint64_t>(stream, n, std::uint64_t{1});
    auto gpu_values = tira::to_gpu(stream, values);
    std::println("copy from a std::vector      {:7.1f} GB/s", gigabytes / seconds(9, [&] { cuda::copy_bytes(stream, values, gpu_values), sync(); }));
    std::println("copy from pinned memory      {:7.1f} GB/s", gigabytes / seconds(9, [&] { cuda::copy_bytes(stream, pinned, gpu_values), sync(); }));

    const int threads = 1024 * stream.device().attribute(cuda::device_attributes::multiprocessor_count);
    auto sums = tira::gpu_buffer<std::uint64_t>(stream, static_cast<std::size_t>(threads));
    sync();
    std::println("a kernel reads its memory    {:7.1f} GB/s", gigabytes / seconds(9, [&] {
        cuda::launch(stream, cuda::distribute<256>(threads), read_all, gpu_values, sums), sync();
    }));
}
