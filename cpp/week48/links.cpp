// How fast are the links of this computer? Run it with the preset gpu: ./build/gpu/week48/w48_links
//
// The first part copies 128 MB to the GPU and back, one after the other and at the same time. The second part measures messages of many sizes, and
// looks for the latency and the time for each byte that fit them best. (These are the two numbers of the model in gpus.hpp.)
#include <algorithm>
#include <cmath>
#include <cuda/algorithm>
#include <cuda/buffer>
#include <cuda/devices>
#include <print>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w48;

namespace {

// The median time of several runs, in seconds.
template <class F>
double median(int runs, F f) {
    std::vector<double> times;
    for (int r = 0; r < runs; ++r) times.push_back(tira::seconds(f));
    std::ranges::nth_element(times, times.begin() + runs / 2);
    return times[static_cast<std::size_t>(runs / 2)];
}

struct Measured {
    std::size_t bytes;
    double seconds;
};

// The link for which the squares of the relative errors, (link.seconds(bytes) / seconds - 1)^2, have the smallest sum. If we took the errors
// in seconds, only the long messages would count, and the latency could be anything.
Link fit(const std::vector<Measured>& times) {
    double aa = 0, ab = 0, bb = 0, a1 = 0, b1 = 0;  // the sums for two equations with two unknown numbers
    for (const Measured& t : times) {
        const double a = 1 / t.seconds, b = static_cast<double>(t.bytes) / t.seconds;
        aa += a * a, ab += a * b, bb += b * b, a1 += a, b1 += b;
    }
    const double determinant = aa * bb - ab * ab;
    return {(a1 * bb - b1 * ab) / determinant, (aa * b1 - ab * a1) / determinant};
}

}  // namespace

int main() {
    const std::size_t n = 32 << 20, bytes = n * sizeof(float);
    const double gigabytes = static_cast<double>(bytes) / 1e9;
    cuda::stream in{tira::gpu()}, work{tira::gpu()}, out{tira::gpu()};
    auto host_in = cuda::make_pinned_buffer<float>(in, n, 1.0f), host_out = cuda::make_pinned_buffer<float>(in, n, 1.0f);
    auto a = tira::gpu_buffer<float>(in, n), b = tira::gpu_buffer<float>(in, n), c = tira::gpu_buffer<float>(in, n);
    in.sync();
    const auto copy_in = [&] { cuda::copy_bytes(in, host_in, a); };
    const auto copy_out = [&] { cuda::copy_bytes(out, b, host_out); };
    const auto kernel = [&] { long_work(work, c, 0); };
    const auto sync = [&] { in.sync(), work.sync(), out.sync(); };

    const double t_in = median(9, [&] { copy_in(), sync(); }), t_out = median(9, [&] { copy_out(), sync(); });
    std::println("copy 128 MB to the GPU        {:7.1f} ms  {:5.1f} GB/s", 1e3 * t_in, gigabytes / t_in);
    std::println("copy 128 MB to the host       {:7.1f} ms  {:5.1f} GB/s", 1e3 * t_out, gigabytes / t_out);
    std::println("both at the same time         {:7.1f} ms", 1e3 * median(9, [&] { copy_in(), copy_out(), sync(); }));
    std::println("a kernel                      {:7.1f} ms", 1e3 * median(9, [&] { kernel(), sync(); }));
    std::println("both copies and the kernel    {:7.1f} ms", 1e3 * median(9, [&] { copy_in(), copy_out(), kernel(), sync(); }));

    // Messages between two GPUs if there are two, and otherwise from the host to the GPU.
    const bool two = cuda::devices.size() >= 2;
    std::println("\nmessages {}", two ? "from GPU 0 to GPU 1" : "from the host to the GPU (there is only one GPU)");
    Gpus gpus(2);
    auto target = tira::gpu_buffer<float>(gpus[1].stream, n);
    gpus.sync();
    std::vector<Measured> times;
    for (std::size_t size = 4; size <= bytes; size *= 4) {
        const span<const float> source(two ? a.data() : host_in.data(), size / sizeof(float));
        const span<float> destination(target.data(), size / sizeof(float));
        times.push_back({size, median(size < 1 << 20 ? 999 : 49, [&] {
            if (two) gpus.copy(0, 1, source, destination);
            else cuda::copy_bytes(gpus[1].stream, source, destination);
            gpus.sync();
        })});
    }
    const Link link = fit(times);
    std::println("latency {:.1f} us, {:.1f} GB/s", 1e6 * link.latency, 1e-9 / link.seconds_per_byte);
    std::println("{:>12}  {:>10}  {:>10}  {:>7}", "bytes", "measured", "model", "error");
    for (const Measured& t : times) std::println("{:12}  {:7.1f} us  {:7.1f} us  {:+6.1f}%", t.bytes, 1e6 * t.seconds, 1e6 * link.seconds(t.bytes), 100 * (link.seconds(t.bytes) / t.seconds - 1));
}
