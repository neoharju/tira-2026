// Speed goals for week 41. Run them with the preset gpu: ./w41_bench [task]
// The inputs and the results are in the memory of the GPU. The times have the launch of the kernel and the wait for
// its end, but not the copies between the host and the GPU.
#include <cmath>
#include <random>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w41;

namespace {

bool bench_blend() {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = 3840 * 2160;  // one 4K image
    std::vector<Rgba> top(n), bottom(n), want(n);
    auto gpu_top = tira::gpu_buffer<Rgba>(stream, n), gpu_bottom = tira::gpu_buffer<Rgba>(stream, n);
    auto got = tira::gpu_buffer<Rgba>(stream, n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            const auto random_pixel = [&](std::uint64_t x) {
                return Rgba{static_cast<std::uint8_t>(x), static_cast<std::uint8_t>(x >> 8), static_cast<std::uint8_t>(x >> 16),
                            static_cast<std::uint8_t>(x >> 24)};
            };
            for (std::size_t i = 0; i < n; ++i) {
                const std::uint64_t x = rng();
                top[i] = random_pixel(x);
                bottom[i] = random_pixel(x >> 32);
            }
            cuda::copy_bytes(stream, top, gpu_top);
            cuda::copy_bytes(stream, bottom, gpu_bottom);
            stream.sync();
        },
        [&] { baseline::blend(top, bottom, want); }, [&] { blend(stream, gpu_top, gpu_bottom, got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == want; }, 9, 411);
    return tira::report("task1 blend (GPU / all cores)", t, 3.0);  // provisional
}

bool bench_mandelbrot() {
    cuda::stream stream{tira::gpu()};
    const int width = 1920, height = 1080;
    const std::uint32_t limit = 2000;
    View view{};
    auto want = tira::gpu_buffer<std::uint32_t>(stream, width * height), got = tira::gpu_buffer<std::uint32_t>(stream, width * height);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {  // a place at the border of the set, where the numbers of steps are very different
            std::mt19937_64 rng(seed);
            const float shift = static_cast<float>(rng() % 1000) * 1e-6f;
            view = {-0.7485f + shift, 0.0950f + shift, 1.5e-6f};
        },
        [&] { baseline::mandelbrot(stream, view, width, height, limit, want), stream.sync(); },
        [&] { mandelbrot(stream, view, width, height, limit, got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 9, 414);
    return tira::report("task4 mandelbrot", t, 1.5);  // provisional
}

bool bench_group_sums() {
    cuda::stream stream{tira::gpu()};
    const std::size_t groups = 10'000;
    std::vector<std::int32_t> values;
    std::vector<std::uint32_t> starts;
    auto gpu_values = tira::gpu_buffer<std::int32_t>(stream, 1);
    auto gpu_starts = tira::gpu_buffer<std::uint32_t>(stream, groups + 1);
    auto want = tira::gpu_buffer<std::int64_t>(stream, groups), got = tira::gpu_buffer<std::int64_t>(stream, groups);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            starts.assign(1, 0);
            for (std::size_t g = 0; g < groups; ++g) starts.push_back(starts.back() + static_cast<std::uint32_t>(rng() % 500));
            values.resize(starts.back() + 1u);
            for (auto& v : values) v = static_cast<std::int32_t>(rng());
            gpu_values = tira::to_gpu(stream, values);
            gpu_starts = tira::to_gpu(stream, starts);
        },
        [&] { baseline::group_sums(stream, gpu_values, gpu_starts, want), stream.sync(); },
        [&] { group_sums(stream, gpu_values, gpu_starts, got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 9, 417);
    return tira::report("task7 group_sums", t, 50.0);  // provisional
}

bool bench_accelerations() {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = 30'000;
    std::vector<Body> bodies(n);
    auto gpu_bodies = tira::gpu_buffer<Body>(stream, n);
    auto want = tira::gpu_buffer<Acceleration>(stream, n), got = tira::gpu_buffer<Acceleration>(stream, n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            std::uniform_real_distribution<float> place(-1, 1), mass(0.1f, 1);
            for (auto& b : bodies) b = {place(rng), place(rng), place(rng), mass(rng)};
            cuda::copy_bytes(stream, bodies, gpu_bodies);
            stream.sync();
        },
        [&] { baseline::accelerations(stream, gpu_bodies, 0.01f, want), stream.sync(); },
        [&] { accelerations(stream, gpu_bodies, 0.01f, got), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, want), b = tira::to_host(stream, got);
            for (std::size_t i = 0; i < n; ++i) {
                const float size = std::hypot(a[i].x, a[i].y, a[i].z) + 1e-3f * static_cast<float>(n);
                if (!(std::hypot(a[i].x - b[i].x, a[i].y - b[i].y, a[i].z - b[i].z) < 1e-3f * size)) return false;
            }
            return true;
        },
        9, 418);
    return tira::report("task8 accelerations", t, 10.0);  // provisional
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_blend},
                             {"task4", bench_mandelbrot},
                             {"task7", bench_group_sums},
                             {"task8", bench_accelerations}}}
        .run(argc, argv);
}
