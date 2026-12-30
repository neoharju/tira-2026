// The comparison of to_e4m3 with the function in the header cuda_fp8.h of CUDA.
#include "checks.hpp"

#include <cuda_fp8.h>

#include <cmath>
#include <cuda/algorithm>
#include <cuda/atomic>
#include <cuda/buffer>
#include <cuda/launch>
#include <cuda/std/bit>
#include <cuda/std/span>
#include <vector>

#include "gpu.hpp"
#include "task5_fp8.hpp"
#include "task7_layout.hpp"

namespace w45 {

namespace {

constexpr int floats_per_thread = 4096;

__global__ void compare_kernel(std::uint32_t first, std::uint64_t many, std::uint64_t* count, std::uint32_t* example) {
    const std::uint64_t base = static_cast<std::uint64_t>(cuda::gpu_thread.rank(cuda::grid)) * floats_per_thread;
    std::uint64_t different = 0;
    for (int i = 0; i < floats_per_thread; ++i) {
        const std::uint64_t offset = base + static_cast<std::uint64_t>(i);
        if (offset >= many) break;
        const std::uint32_t bits = static_cast<std::uint32_t>(static_cast<std::uint64_t>(first) + offset);
        const float x = cuda::std::bit_cast<float>(bits);
        const std::uint8_t yours = to_e4m3(x), right = __nv_cvt_float_to_fp8(x, __NV_SATFINITE, __NV_E4M3);
        if (yours == right || (x != x && (yours & 0x7f) == 0x7f)) continue;
        ++different;
        cuda::atomic_ref<std::uint32_t, cuda::thread_scope_device>{*example}.store(bits, cuda::std::memory_order_relaxed);
    }
    if (different != 0) cuda::atomic_ref<std::uint64_t, cuda::thread_scope_device>{*count}.fetch_add(different, cuda::std::memory_order_relaxed);
}

__global__ void from_e4m3_kernel(cuda::std::span<float> out) {
    const auto code = cuda::gpu_thread.rank(cuda::grid);
    if (code < out.size()) out[code] = from_e4m3(static_cast<std::uint8_t>(code));
}

__global__ void layout_kernel(int* ok) {
    if (cuda::gpu_thread.rank(cuda::grid) != 0) return;
    const Layout example{{3, 10}, {2, 1}};
    bool good = size(example) == 6 && place(example, 4) == 11;
    good &= simplify({{2, 1}, {1, 77}, {6, 2}}) == Layout{{12, 1}};
    good &= simplify(compose({{6, 8}, {2, 2}}, {{4, 3}, {3, 1}})) == Layout{{2, 24}, {2, 2}, {3, 8}};
    good &= simplify(inverse({{3, 2}, {2, 1}})) == Layout{{2, 3}, {3, 1}};
    *ok = good ? 1 : 0;
}

}  // namespace

Differences compare_e4m3(cuda::stream_ref stream, std::uint32_t first, std::uint64_t many) {
    if (many == 0) return {};
    auto count_buf = cuda::make_device_buffer<std::uint64_t>(stream, stream.device(), 1, std::uint64_t{0});
    auto example_buf = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), 1, std::uint32_t{0});
    std::uint64_t host_count = 0;
    std::uint32_t host_example = 0;
    const std::uint64_t threads = (many + floats_per_thread - 1) / floats_per_thread;
    cuda::launch(stream, tira::distribute<256>(threads), compare_kernel, first, many, count_buf.data(), example_buf.data());
    cuda::copy_bytes(stream, count_buf, cuda::std::span<std::uint64_t>(&host_count, 1));
    cuda::copy_bytes(stream, example_buf, cuda::std::span<std::uint32_t>(&host_example, 1));
    stream.sync();
    return {host_count, cuda::std::bit_cast<float>(host_example)};
}

bool check_from_e4m3_on_gpu(cuda::stream_ref stream) {
    auto gpu_out = cuda::make_device_buffer<float>(stream, stream.device(), 256, cuda::no_init);
    cuda::launch(stream, cuda::distribute<256>(256), from_e4m3_kernel, cuda::std::span<float>(gpu_out));
    std::vector<float> got(256);
    cuda::copy_bytes(stream, gpu_out, got);
    stream.sync();
    for (int code = 0; code < 256; ++code) {
        const float value = got[static_cast<std::size_t>(code)];
        const int e = code >> 3 & 15, m = code & 7;
        if (e == 15 && m == 7) {
            if (!std::isnan(value)) return false;
            continue;
        }
        const double expected = e > 0 ? std::ldexp(1 + m / 8.0, e - 7) : std::ldexp(m / 8.0, -6);
        if (std::abs(value) != static_cast<float>(expected) || std::signbit(value) != (code >= 128)) return false;
    }
    return true;
}

bool check_layout_on_gpu(cuda::stream_ref stream) {
    auto ok = cuda::make_device_buffer<int>(stream, stream.device(), 1, 0);
    cuda::launch(stream, cuda::make_config(cuda::block_dims<1>(), cuda::grid_dims(1)), layout_kernel, ok.data());
    int result = 0;
    cuda::copy_bytes(stream, ok, cuda::std::span<int>(&result, 1));
    stream.sync();
    return result == 1;
}

}  // namespace w45
