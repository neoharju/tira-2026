// Small helpers for the tests and the benchmarks of Part VI (weeks 41-48).
#pragma once
#include <cuda/algorithm>
#include <cuda/buffer>
#include <cuda/devices>
#include <cuda/std/span>
#include <cuda/stream>
#include <vector>

namespace tira {

// The GPU that the tests and the benchmarks use.
inline cuda::device_ref gpu() { return cuda::devices[0]; }

// In the preset gpu-debug, the kernels run in compute-sanitizer and are much slower. The tests use smaller inputs then.
#ifdef TIRA_GPU_CHECK
inline constexpr bool checked = true;
#else
inline constexpr bool checked = false;
#endif

// Copies the values into the memory of the GPU. The copy is complete when the function returns.
template <class T>
cuda::device_buffer<T> to_gpu(cuda::stream_ref stream, const std::vector<T>& values) {
    auto buffer = cuda::make_device_buffer<T>(stream, stream.device(), values.size(), cuda::no_init);
    if (!values.empty()) cuda::copy_bytes(stream, values, buffer);
    stream.sync();
    return buffer;
}

// Memory on the GPU for n values. The values are not set.
template <class T>
cuda::device_buffer<T> gpu_buffer(cuda::stream_ref stream, std::size_t n) {
    return cuda::make_device_buffer<T>(stream, stream.device(), n, cuda::no_init);
}

// Waits for the stream and copies the values into the memory of the host.
template <class T>
std::vector<T> to_host(cuda::stream_ref stream, const cuda::device_buffer<T>& buffer) {
    std::vector<T> values(buffer.size());
    if (!values.empty()) cuda::copy_bytes(stream, buffer, values);
    stream.sync();
    return values;
}

}  // namespace tira
