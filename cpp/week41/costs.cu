// What does a launch cost, and what does a copy cost? Run it with the preset gpu: ./build/gpu/week41/w41_costs
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cuda/launch>
#include <cuda_runtime.h>
#include <print>
#include <stdexcept>
#include <vector>

#include "gpu.hpp"

namespace {

void check_cuda(cudaError_t error) {
    if (error != cudaSuccess) throw std::runtime_error(cudaGetErrorString(error));
}

struct Event {
    cudaEvent_t handle = nullptr;
    Event() { check_cuda(cudaEventCreate(&handle)); }
    ~Event() {
        if (handle) cudaEventDestroy(handle);
    }
    Event(const Event&) = delete;
    Event& operator=(const Event&) = delete;
};

__global__ void nothing() {}

// Each thread adds up its part of the array. The write stops the compiler from removing the sum.
__global__ void read_all(cuda::std::span<const std::uint64_t> values, cuda::std::span<std::uint64_t> sums) {
    const std::size_t threads = cuda::gpu_thread.count(cuda::grid);
    std::uint64_t sum = 0;
    for (std::size_t i = cuda::gpu_thread.rank(cuda::grid); i < values.size(); i += threads) sum += values[i];
    sums[cuda::gpu_thread.rank(cuda::grid)] = sum;
}

struct NoOp {
    void operator()() const {}
};

// The median time of several runs, in seconds. Optional `after` runs outside the timed window.
template <class F, class After = NoOp>
double seconds(int runs, F f, After after = {}) {
    std::vector<double> times;
    times.reserve(static_cast<std::size_t>(runs));
    for (int r = 0; r < runs; ++r) {
        const auto start = std::chrono::steady_clock::now();
        f();
        times.push_back(std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count());
        after();
    }
    std::ranges::nth_element(times, times.begin() + runs / 2);
    return times[static_cast<std::size_t>(runs / 2)];
}

// The median GPU-side time of several runs, measured with CUDA events to avoid host wake-up jitter.
template <class F>
double gpu_seconds(cuda::stream_ref stream, int runs, F f) {
    Event start, stop;
    std::vector<double> times;
    times.reserve(static_cast<std::size_t>(runs));
    for (int r = 0; r < runs; ++r) {
        check_cuda(cudaEventRecord(start.handle, stream.get()));
        f();
        check_cuda(cudaEventRecord(stop.handle, stream.get()));
        check_cuda(cudaEventSynchronize(stop.handle));
        float ms = 0;
        check_cuda(cudaEventElapsedTime(&ms, start.handle, stop.handle));
        times.push_back(static_cast<double>(ms) * 1e-3);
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
    std::println("start a kernel, don't wait   {:7.1f} us", 1e6 / launches * seconds(
                                                                                9,
                                                                                [&] {
                                                                                    for (int i = 0; i < launches; ++i)
                                                                                        cuda::launch(stream, one_block, nothing);
                                                                                },
                                                                                sync));  // drain between runs so the pushbuffer doesn't stall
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
    cuda::copy_bytes(stream, pinned, gpu_values);
    sync();
    std::println("copy from a std::vector      {:7.1f} GB/s", gigabytes / seconds(9, [&] { cuda::copy_bytes(stream, values, gpu_values), sync(); }));
    std::println("copy from pinned memory      {:7.1f} GB/s", gigabytes / seconds(9, [&] { cuda::copy_bytes(stream, pinned, gpu_values), sync(); }));

    const std::size_t threads = static_cast<std::size_t>(stream.device().attribute(cuda::device_attributes::max_threads_per_multiprocessor)) *
                                static_cast<std::size_t>(stream.device().attribute(cuda::device_attributes::multiprocessor_count));
    auto sums = tira::gpu_buffer<std::uint64_t>(stream, threads);
    const auto read_config = tira::distribute<256>(threads);
    cuda::launch(stream, read_config, read_all, gpu_values, sums);  // warm-up before timing
    sync();
    std::println("a kernel reads its memory    {:7.1f} GB/s",
                 gigabytes / gpu_seconds(stream, 9, [&] { cuda::launch(stream, read_config, read_all, gpu_values, sums); }));
}
