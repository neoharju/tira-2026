// Small helpers for the tests and the benchmarks of Part VI (weeks 41-49).
#pragma once
#include <cuda_runtime.h>
#include <cuda/algorithm>
#include <cuda/buffer>
#include <cuda/devices>
#ifdef __CUDACC__
#include <cuda/launch>
#endif
#include <cuda/std/span>
#include <cuda/stream>

#include <cstddef>
#include <cstdint>
#include <ranges>
#include <stdexcept>
#include <string>
#include <type_traits>
#include <vector>

namespace tira {

// Checks a CUDA runtime status code and throws with cudaGetErrorString on failure.
inline void check_cuda(cudaError_t err, const char* what = "CUDA call") {
    if (err != cudaSuccess) {
        throw std::runtime_error(std::string(what) + ": " + cudaGetErrorString(err));
    }
}

// The GPU that the tests and the benchmarks use.
[[nodiscard]] inline cuda::device_ref gpu() {
    if (cuda::devices.size() == 0) {
        throw std::runtime_error("No CUDA device available. Run nvidia-smi.");
    }
    return cuda::devices[0];
}

#ifdef __CUDACC__
// 64-bit equivalent of cuda::distribute<Block>, whose CCCL 13.5 overload only accepts signed int
// and therefore truncates or overflows past INT_MAX - Block + 1.
template <int Block>
[[nodiscard]] constexpr auto distribute(std::uint64_t n) noexcept {
    static_assert(Block > 0);
    const auto blocks =
        static_cast<unsigned int>((n + static_cast<std::uint64_t>(Block - 1)) / static_cast<std::uint64_t>(Block));
    return cuda::make_config(cuda::block_dims<Block>(), cuda::grid_dims(blocks));
}
#endif

// In the preset gpu-debug, the kernels run in compute-sanitizer and are much slower. The tests use smaller inputs then.
#ifdef TIRA_GPU_CHECK
inline constexpr bool checked = true;
#else
inline constexpr bool checked = false;
#endif

// Copies any contiguous range of trivially copyable values into GPU memory.
// The copy is complete when the function returns.
template <class R>
    requires std::ranges::contiguous_range<const R> && std::ranges::sized_range<const R> &&
             std::is_trivially_copyable_v<std::ranges::range_value_t<const R>>
[[nodiscard]] cuda::device_buffer<std::ranges::range_value_t<const R>> to_gpu(cuda::stream_ref stream,
                                                                              const R& values) {
    using T = std::ranges::range_value_t<const R>;
    const std::size_t n = std::ranges::size(values);
    auto buffer = cuda::make_device_buffer<T>(stream, stream.device(), n, cuda::no_init);
    if (n > 0) cuda::copy_bytes(stream, cuda::std::span<const T>(std::ranges::data(values), n), buffer);
    stream.sync();
    return buffer;
}

// Memory on the GPU for n values. The values are not set.
template <class T>
    requires std::is_trivially_copyable_v<T>
[[nodiscard]] cuda::device_buffer<T> gpu_buffer(cuda::stream_ref stream, std::size_t n) {
    return cuda::make_device_buffer<T>(stream, stream.device(), n, cuda::no_init);
}

// Waits for the stream and copies the values into the memory of the host.
template <class T>
    requires std::is_trivially_copyable_v<T>
[[nodiscard]] std::vector<T> to_host(cuda::stream_ref stream, const cuda::device_buffer<T>& buffer) {
    std::vector<T> values(buffer.size());
    if (!values.empty()) cuda::copy_bytes(stream, buffer, values);
    stream.sync();
    return values;
}

}  // namespace tira
