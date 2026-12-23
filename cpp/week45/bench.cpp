// Speed goals for week 45. Run them with the preset gpu: ./w45_bench [task]
// The matrices and the results are in the memory of the GPU. The times have the launch of the kernel and the wait for its end,
// but not the copy of the matrices.
#include <cstdint>
#include <print>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w45;

namespace {

float to_float(float x) { return x; }

// Random integers from -4 to 4, so all sums are exact. The number at the place p depends only on p and on the seed.
template <class T>
void fill(std::vector<T>& values, std::uint64_t seed) {
#pragma omp parallel for
    for (std::size_t p = 0; p < values.size(); ++p) {
        std::uint64_t x = (seed + p + 1) * 0x9e3779b97f4a7c15u;
        x = (x ^ x >> 30) * 0xbf58476d1ce4e5b9u;
        const float value = static_cast<float>(static_cast<int>((x >> 32) * 9 >> 32) - 4);
        if constexpr (std::is_same_v<T, half>) values[p] = __float2half(value);
        else values[p] = to_float(value);
    }
}

// A product of two square matrices with n rows. Both functions get the same new matrices in each round.
template <class T, class Baseline, class Yours>
bool bench_product(const char* name, int size, Baseline baseline, Yours yours, int rounds, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    const Shape shape{size, size, size};
    const auto n = static_cast<std::size_t>(size);
    std::vector<T> values(n * n);
    auto a = tira::gpu_buffer<T>(stream, n * n), b = tira::gpu_buffer<T>(stream, n * n);
    auto want = tira::gpu_buffer<float>(stream, n * n), got = tira::gpu_buffer<float>(stream, n * n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill(values, seed);
            cuda::copy_bytes(stream, values, a);
            stream.sync();
            fill(values, seed + n * n);
            cuda::copy_bytes(stream, values, b);
            stream.sync();
        },
        [&] { baseline(stream, shape, span<const T>(a), span<const T>(b), span<float>(want)), stream.sync(); },
        [&] { yours(stream, shape, span<const T>(a), span<const T>(b), span<float>(got)), stream.sync(); }, [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, rounds, salt);
    if (t.ok) std::println("{:.0f} billion operations per second", 2.0 * size * size * size / t.yours / 1e9);
    return tira::report(name, t, goal);
}

bool bench_tiles() {
    const auto simple = [](cuda::stream_ref stream, Shape shape, span<const float> a, span<const float> b, span<float> c) { baseline::multiply(stream, shape, a, b, c); };
    return bench_product<float>("task1 multiply (tiles / one thread for each number)", 2048, simple, multiply, 9, 451, 6.0);  // provisional
}

bool bench_wmma() { return bench_product<half>("task2 multiply_wmma (tiles / no tiles)", 4096, baseline::multiply_wmma, multiply_wmma, 9, 452, 5.0); }  // provisional

bool bench_two_buffers() {
    return bench_product<half>("task4 multiply_two_buffers (two buffers / one buffer)", 4096, baseline::multiply_one_buffer, multiply_two_buffers, 15, 454, 1.1);  // provisional
}

bool bench_blocks() {
    cuda::stream stream{tira::gpu()};
    const int size = 2048;
    const Shape shape{size, size, size};
    const std::size_t n = std::size_t{2048} * 2048;
    std::vector<std::int8_t> values(n), exponents(n / 32);
    auto a = tira::gpu_buffer<std::int8_t>(stream, n), b = tira::gpu_buffer<std::int8_t>(stream, n);
    auto a_exponents = tira::gpu_buffer<std::int8_t>(stream, n / 32), b_exponents = tira::gpu_buffer<std::int8_t>(stream, n / 32);
    auto want = tira::gpu_buffer<float>(stream, n), got = tira::gpu_buffer<float>(stream, n);
    const auto random = [&](std::vector<std::int8_t>& v, std::uint64_t seed, std::uint64_t many, cuda::device_buffer<std::int8_t>& to) {
#pragma omp parallel for
        for (std::size_t p = 0; p < v.size(); ++p) {
            std::uint64_t x = (seed + p + 1) * 0x9e3779b97f4a7c15u;
            x = (x ^ x >> 30) * 0xbf58476d1ce4e5b9u;
            v[p] = static_cast<std::int8_t>(static_cast<int>((x >> 32) * many >> 32) - static_cast<int>(many / 2));
        }
        cuda::copy_bytes(stream, v, to);
        stream.sync();
    };
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            random(values, seed, 255, a);
            random(values, seed + n, 255, b);
            random(exponents, seed + 2 * n, 3, a_exponents);  // only the exponents -1, 0 and 1, so all sums are exact
            random(exponents, seed + 3 * n, 3, b_exponents);
        },
        [&] { baseline::multiply_blocks(stream, shape, {a, a_exponents}, {b, b_exponents}, want), stream.sync(); },
        [&] { multiply_blocks(stream, shape, {a, a_exponents}, {b, b_exponents}, got), stream.sync(); }, [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 5, 456);
    if (t.ok) std::println("{:.0f} billion operations per second", 2.0 * size * size * size / t.yours / 1e9);
    return tira::report("task6 multiply_blocks (matrix units / one thread for each number)", t, 150.0);  // provisional
}

bool bench_fast() { return bench_product<half>("task8 multiply_fast (yours / one buffer)", 4096, baseline::multiply_one_buffer, multiply_fast, 15, 458, 1.4); }  // provisional

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_tiles}, {"task2", bench_wmma}, {"task4", bench_two_buffers}, {"task6", bench_blocks}, {"task8", bench_fast}}}.run(argc, argv);
}
