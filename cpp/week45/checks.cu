// The comparison of to_e4m3 with the function in the header cuda_fp8.h of CUDA.
#include "checks.hpp"

#include <cuda_fp8.h>

#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/buffer>
#include <cuda/launch>
#include <cuda/std/bit>
#include <vector>

#include "task5_fp8.hpp"

namespace w45 {

namespace {

constexpr int floats_per_thread = 4096;

__global__ void compare_kernel(std::uint32_t first, std::uint32_t* count, std::uint32_t* example) {
    const auto thread = static_cast<std::uint32_t>(cuda::gpu_thread.rank(cuda::grid));
    std::uint32_t different = 0;
    for (int i = 0; i < floats_per_thread; ++i) {
        const std::uint32_t bits = first + thread * floats_per_thread + i;
        const float x = cuda::std::bit_cast<float>(bits);
        const std::uint8_t yours = to_e4m3(x), right = __nv_cvt_float_to_fp8(x, __NV_SATFINITE, __NV_E4M3);
        if (yours == right || (x != x && (yours & 0x7f) == 0x7f)) continue;
        ++different;
        cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>{*example}.store(bits, cuda::std::memory_order_relaxed);
    }
    if (different != 0) cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>{*count}.fetch_add(different, cuda::std::memory_order_relaxed);
}

}  // namespace

Differences compare_e4m3(cuda::stream_ref stream, std::uint32_t first, std::uint64_t many) {
    auto numbers = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), 2, 0u);
    std::vector<std::uint32_t> on_host(2);
    cuda::launch(stream, cuda::distribute<256>(many / floats_per_thread), compare_kernel, first, numbers.data(), numbers.data() + 1);
    cuda::copy_bytes(stream, numbers, on_host);
    stream.sync();
    return {on_host[0], cuda::std::bit_cast<float>(on_host[1])};
}

}  // namespace w45
