// Tests for week 41. Run one task: ./w41_test --test-case="task1*"
#include <cuda_occupancy.h>
#include <cuda_runtime.h>
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <random>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w41;

namespace {

using Rng = std::mt19937_64;

int number(Rng& rng, int low, int high) { return low + static_cast<int>(rng() % static_cast<unsigned>(high - low + 1)); }

std::vector<Rgba> random_image(std::size_t n, Rng& rng) {
    std::vector<Rgba> image(n);
    for (auto& p : image) {
        const std::uint64_t x = rng();
        p = {static_cast<std::uint8_t>(x), static_cast<std::uint8_t>(x >> 8), static_cast<std::uint8_t>(x >> 16),
             static_cast<std::uint8_t>(x >> 24)};
        if (x >> 60 == 0) p.a = 0;
        if (x >> 60 == 1) p.a = 255;
    }
    return image;
}

}  // namespace

TEST_CASE("task1 blend") {
    cuda::stream stream{tira::gpu()};
    Rng rng(1);
    for (const std::size_t n : {std::size_t{1}, std::size_t{255}, std::size_t{256}, std::size_t{257}, std::size_t{1000}, std::size_t{100'000}}) {
        CAPTURE(n);
        const auto top = random_image(n, rng), bottom = random_image(n, rng);
        std::vector<Rgba> expected(n);
        baseline::blend(top, bottom, expected);
        const auto gpu_top = tira::to_gpu(stream, top), gpu_bottom = tira::to_gpu(stream, bottom);
        auto out = tira::to_gpu(stream, std::vector<Rgba>(n, Rgba{1, 2, 3, 4}));
        blend(stream, gpu_top, gpu_bottom, out);
        CHECK((tira::to_host(stream, out) == expected));
        CHECK((tira::to_host(stream, gpu_top) == top));  // the images themselves don't change
    }
}

TEST_CASE("task2 places") {
    cuda::stream stream{tira::gpu()};
    for (const auto& [width, height] : {std::pair{16, 16}, {64, 32}, {1, 1}, {17, 33}, {100, 5}, {333, 250}}) {
        CAPTURE(width);
        CAPTURE(height);
        const std::size_t n = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
        auto out = tira::to_gpu(stream, std::vector<Place>(n, Place{-1, -1, -1, -1}));
        places(stream, width, height, out);
        const auto got = tira::to_host(stream, out);
        int wrong = 0;
        for (int y = 0; y < height; ++y)
            for (int x = 0; x < width; ++x) {
                const int thread = y % 16 * 16 + x % 16;
                const Place expected{x / 16, y / 16, thread / 32, thread % 32};
                wrong += !(got[static_cast<std::size_t>(y) * static_cast<std::size_t>(width) + static_cast<std::size_t>(x)] == expected);
            }
        CHECK(wrong == 0);
    }
}

TEST_CASE("task3 busy_lanes") {
    // One warp: 31 lanes need one step and one lane needs 33. The sum is 64, and the warp has 32 * 33 lane steps.
    std::vector<std::uint32_t> steps(32, 1);
    steps[5] = 33;
    CHECK(busy_lanes(steps, 32, 1, 32) == doctest::Approx(64.0 / (32 * 33)));
    CHECK(busy_lanes(steps, 8, 4, 8) == doctest::Approx(64.0 / (32 * 33)));
    CHECK(busy_lanes(std::vector<std::uint32_t>(64, 7), 64, 1, 32) == doctest::Approx(1.0));
    CHECK(busy_lanes(std::vector<std::uint32_t>(64, 0), 64, 1, 32) == doctest::Approx(1.0));

    // Four rows with 10, 0, 0 and 0 steps. A warp of 32 x 1 has equal lanes, and a warp of 8 x 4 doesn't.
    std::vector<std::uint32_t> rows(32 * 4, 0);
    std::fill_n(rows.begin(), 32, 10u);
    CHECK(busy_lanes(rows, 32, 4, 32) == doctest::Approx(1.0));
    CHECK(busy_lanes(rows, 32, 4, 8) == doctest::Approx(0.25));

    Rng rng(3);
    for (const int warp_width : {1, 2, 4, 8, 16, 32}) {
        CAPTURE(warp_width);
        const int warp_height = 32 / warp_width, width = 3 * warp_width, height = 5 * warp_height;
        std::vector<std::uint32_t> image(static_cast<std::size_t>(width * height));
        for (auto& s : image) {
            const std::uint64_t a = rng() % 1000;
            const std::uint64_t b = rng() % 1000;
            s = static_cast<std::uint32_t>(a * b);
        }
        double sum = 0;
        std::vector<double> longest(15, 0);
        for (int y = 0; y < height; ++y)
            for (int x = 0; x < width; ++x) {
                const double s = image[static_cast<std::size_t>(y * width + x)];
                sum += s;
                auto& l = longest[static_cast<std::size_t>(y / warp_height * 3 + x / warp_width)];
                l = std::max(l, s);
            }
        double all = 0;
        for (const double l : longest) all += 32 * l;
        CHECK(busy_lanes(image, width, height, warp_width) == doctest::Approx(sum / all));
    }

    // The sums don't fit into 32 bits. Alternating values ensure 32-bit wraparound breaks the ratio.
    std::vector<std::uint32_t> large(32 * 64);
    for (std::size_t i = 0; i < large.size(); ++i) large[i] = i % 2 == 0 ? 2'000'000'000u : 4'000'000'000u;
    CHECK(busy_lanes(large, 32, 64, 32) == doctest::Approx(0.75));
}

TEST_CASE("task4 mandelbrot") {
    cuda::stream stream{tira::gpu()};
    const int scale = tira::checked ? 4 : 1;
    struct Case {
        View view;
        int width, height;
        std::uint32_t limit;
    };
    for (const auto& [view, width, height, limit] : {Case{{-2.2f, -1.25f, 0.01f * static_cast<float>(scale)}, 320 / scale, 250 / scale, 1000},
                                                     Case{{-0.7480f, 0.0950f, 1e-5f}, 333 / scale, 101 / scale, 3000},
                                                     Case{{0.0f, 0.0f, 0.1f}, 1, 1, 50}, Case{{-0.5f, 0.0f, 0.001f}, 7, 3, 1},
                                                     Case{{3.0f, 3.0f, 0.1f}, 64, 16, 100}}) {
        CAPTURE(width);
        CAPTURE(limit);
        std::vector<std::uint32_t> expected(static_cast<std::size_t>(width * height));
#pragma omp parallel for schedule(dynamic)
        for (int y = 0; y < height; ++y)
            for (int x = 0; x < width; ++x)
                expected[static_cast<std::size_t>(y * width + x)] = mandelbrot_steps(point_of(view, x, y), limit);
        auto out = tira::to_gpu(stream, std::vector<std::uint32_t>(expected.size(), 12345u));
        mandelbrot(stream, view, width, height, limit, out);
        CHECK((tira::to_host(stream, out) == expected));
    }
}

TEST_CASE("task5 blocks_in_sm") {
    // The multiprocessors of five architectures: Turing, Ampere (data center and GeForce), Hopper and Blackwell Ultra.
    struct Architecture {
        int major, minor, warps, blocks, shared_bytes, shared_unit;
    };
    const Sm turing{32, 16, 65536, 65536, 256};
    CHECK(blocks_in_sm({256, 16, 0}, turing) == 4);        // 32 warps / 8 warps for each block
    CHECK(blocks_in_sm({256, 100, 0}, turing) == 2);       // the registers: 4 warps in each of the 4 parts
    CHECK(blocks_in_sm({32, 16, 0}, turing) == 16);        // not more than 16 blocks
    CHECK(blocks_in_sm({128, 16, 20'000}, turing) == 3);   // 65536 / 20224 bytes
    for (const Architecture& a : {Architecture{7, 5, 32, 16, 65536, 256}, Architecture{8, 0, 64, 32, 167936, 128},
                                  Architecture{8, 6, 48, 16, 102400, 128}, Architecture{9, 0, 64, 32, 233472, 128},
                                  Architecture{10, 3, 64, 32, 233472, 128}}) {
        CAPTURE(a.major);
        CAPTURE(a.minor);
        const Sm sm{a.warps, a.blocks, 65536, a.shared_bytes, a.shared_unit};
        cudaOccDeviceProp properties;
        properties.computeMajor = a.major;
        properties.computeMinor = a.minor;
        properties.maxThreadsPerBlock = 1024;
        properties.maxThreadsPerMultiprocessor = a.warps * 32;
        properties.regsPerBlock = properties.regsPerMultiprocessor = 65536;
        properties.warpSize = 32;
        properties.sharedMemPerBlock = 49152;
        properties.sharedMemPerMultiprocessor = static_cast<std::size_t>(a.shared_bytes);
        properties.sharedMemPerBlockOptin = static_cast<std::size_t>(a.shared_bytes);
        properties.numSms = 30;
        int wrong = 0;
        for (const int threads : {1, 32, 33, 64, 100, 128, 200, 256, 384, 512, 1000, 1024})
            for (int registers = 1; registers <= 255; registers += 1 + registers / 16)
                for (const int shared : {0, 4, 256, 257, 1000, 4096, 10'000, 16'384, 20'000, 48'000}) {
                    if ((registers + 7) / 8 * 8 * ((threads + 31) / 32 * 32) > 65536) continue;  // such a block never fits
                    cudaOccFuncAttributes attributes;
                    attributes.maxThreadsPerBlock = 1024;
                    attributes.numRegs = registers;
                    attributes.sharedSizeBytes = static_cast<std::size_t>(shared);
                    cudaOccDeviceState state;
                    cudaOccResult result;
                    if (cudaOccMaxActiveBlocksPerMultiprocessor(&result, &properties, &attributes, &state, threads, 0) != CUDA_OCC_SUCCESS) {
                        ++wrong;
                        continue;
                    }
                    wrong += blocks_in_sm({threads, registers, shared}, sm) != result.activeBlocksPerMultiprocessor;
                }
        CHECK(wrong == 0);
    }
}

TEST_CASE("task6 smooth") {
    cuda::stream stream{tira::gpu()};
    Rng rng(6);
    for (const std::size_t n : {std::size_t{256}, std::size_t{2}, std::size_t{100}, std::size_t{255}, std::size_t{257}, std::size_t{513}, std::size_t{1024}, std::size_t{20'000}}) {
        CAPTURE(n);
        std::vector<float> in(n);
        for (auto& x : in) x = static_cast<float>(number(rng, -1000, 1000));
        std::vector<float> expected(n);
        for (std::size_t i = 0; i < n; ++i)
            expected[i] = i == 0 ? (in[0] + in[1]) / 2 : i == n - 1 ? (in[i - 1] + in[i]) / 2 : (in[i - 1] + in[i] + in[i + 1]) / 3;
        const auto gpu_in = tira::to_gpu(stream, in);
        auto out = tira::to_gpu(stream, std::vector<float>(n, -1.0f));
        smooth(stream, gpu_in, out);
        CHECK((tira::to_host(stream, out) == expected));
    }
}

TEST_CASE("task7 group_sums") {
    cuda::stream stream{tira::gpu()};
    Rng rng(7);
    for (const int groups : {1, 2, 40, 256, tira::checked ? 500 : 3000}) {
        CAPTURE(groups);
        std::vector<std::uint32_t> starts{0};
        for (int g = 0; g < groups; ++g) starts.push_back(starts.back() + static_cast<std::uint32_t>(rng() % 4 == 0 ? 0 : number(rng, 1, 500)));
        std::vector<std::int32_t> values(starts.back() + 1u);  // one value more, so that the memory isn't empty
        for (auto& v : values) v = static_cast<std::int32_t>(rng());
        std::vector<std::int64_t> expected(static_cast<std::size_t>(groups), 0);
        for (std::size_t g = 0; g < expected.size(); ++g)
            for (std::uint32_t i = starts[g]; i < starts[g + 1]; ++i) expected[g] += values[i];
        const auto gpu_values = tira::to_gpu(stream, values);
        const auto gpu_starts = tira::to_gpu(stream, starts);
        auto out = tira::to_gpu(stream, std::vector<std::int64_t>(expected.size(), 77));
        group_sums(stream, gpu_values, gpu_starts, out);
        CHECK((tira::to_host(stream, out) == expected));
    }
}

TEST_CASE("task8 accelerations") {
    cuda::stream stream{tira::gpu()};
    Rng rng(8);
    std::uniform_real_distribution<float> place(-1, 1), mass(0.1f, 1);
    for (const std::size_t n : {std::size_t{1}, std::size_t{2}, std::size_t{100}, std::size_t{256}, std::size_t{tira::checked ? 500 : 2500}}) {
        CAPTURE(n);
        std::vector<Body> bodies(n);
        for (auto& b : bodies) b = {place(rng), place(rng), place(rng), mass(rng)};
        const float softening = 0.01f;
        std::vector<std::array<double, 3>> expected(n);
#pragma omp parallel for schedule(static)
        for (std::size_t i = 0; i < n; ++i) {
            std::array<double, 3> a{};
            for (const Body& b : bodies) {
                const double dx = double{b.x} - bodies[i].x, dy = double{b.y} - bodies[i].y, dz = double{b.z} - bodies[i].z;
                const double w = b.mass / std::pow(dx * dx + dy * dy + dz * dz + softening, 1.5);
                a[0] += w * dx, a[1] += w * dy, a[2] += w * dz;
            }
            expected[i] = a;
        }
        const auto gpu_bodies = tira::to_gpu(stream, bodies);
        auto out = tira::to_gpu(stream, std::vector<Acceleration>(n, Acceleration{9, 9, 9, 9}));
        accelerations(stream, gpu_bodies, softening, out);
        const auto got = tira::to_host(stream, out);
        bool all_finite = true;
        double worst = 0;
        for (std::size_t i = 0; i < n; ++i) {
            const auto& e = expected[i];
            const double size = std::sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]) + 1e-3 * static_cast<double>(n);
            const double ex = std::abs(got[i].x - e[0]) / size;
            const double ey = std::abs(got[i].y - e[1]) / size;
            const double ez = std::abs(got[i].z - e[2]) / size;
            all_finite &= std::isfinite(ex) && std::isfinite(ey) && std::isfinite(ez);
            worst = std::max({worst, ex, ey, ez});
        }
        CHECK(all_finite);
        CHECK(worst < 1e-4);
    }
}
