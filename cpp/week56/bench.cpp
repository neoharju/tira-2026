// Benchmarks for Week 56: Blackwell B200/B300 PTX & runnable RTX 2000/3000/4000 kernels.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <print>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w56;

namespace {

void fill_floats(std::vector<float>& v, std::uint64_t seed) {
#pragma omp parallel for
    for (std::size_t i = 0; i < v.size(); ++i) {
        std::uint64_t x = (seed + i + 1) * 0x9e3779b97f4a7c15ull;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ull;
        v[i] = static_cast<float>(static_cast<int>((x >> 32) % 2001) - 1000) * 0.001f;
    }
}

void fill_halfs(std::vector<half>& v, std::uint64_t seed) {
#pragma omp parallel for
    for (std::size_t i = 0; i < v.size(); ++i) {
        std::uint64_t x = (seed + i + 1) * 0x9e3779b97f4a7c15ull;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ull;
        v[i] = __float2half(static_cast<float>(static_cast<int>((x >> 32) % 7) - 3));
    }
}

bool approx_equal(const std::vector<float>& a, const std::vector<float>& b, float tol) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); ++i) {
        const float denom = std::max(1.0f, std::fabs(b[i]));
        if (std::fabs(a[i] - b[i]) > tol * denom) return false;
    }
    return true;
}

bool bench_task1() {
    cuda::stream stream{tira::gpu()};
    constexpr std::size_t n = 1u << 24;  // 16M floats = 64 MB
    std::vector<float> h_in(n);
    auto d_in = tira::gpu_buffer<float>(stream, n);
    auto d_want = tira::gpu_buffer<float>(stream, n);
    auto d_got = tira::gpu_buffer<float>(stream, n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_floats(h_in, seed);
            cuda::copy_bytes(stream, h_in, d_in);
            stream.sync();
        },
        [&] { baseline::ring_transform(stream, d_in, d_want), stream.sync(); },
        [&] { ring_transform(stream, d_in, d_got, 4), stream.sync(); },
        [&] { return approx_equal(tira::to_host(stream, d_got), tira::to_host(stream, d_want), 1e-5f); },
        9, 561);
    return tira::report("task1 mbarrier_ring", t, 1.05);
}

bool bench_task2() {
    cuda::stream stream{tira::gpu()};
    const Shape s{1024, 1024, 1024};
    const std::size_t n = static_cast<std::size_t>(s.m) * s.k;
    std::vector<half> h_buf(n);
    auto d_a = tira::gpu_buffer<half>(stream, n);
    auto d_b = tira::gpu_buffer<half>(stream, n);
    auto d_want = tira::gpu_buffer<float>(stream, n);
    auto d_got = tira::gpu_buffer<float>(stream, n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_halfs(h_buf, seed);
            cuda::copy_bytes(stream, h_buf, d_a);
            stream.sync();
            fill_halfs(h_buf, seed + n);
            cuda::copy_bytes(stream, h_buf, d_b);
            stream.sync();
        },
        [&] { baseline::warp_spec_gemm(stream, s, d_a, d_b, d_want), stream.sync(); },
        [&] { warp_spec_gemm(stream, s, d_a, d_b, d_got), stream.sync(); },
        [&] { return tira::to_host(stream, d_got) == tira::to_host(stream, d_want); },
        7, 562);
    if (t.ok) std::println("  warp_spec_gemm: {:.1f} TFLOP/s", 2.0 * s.m * s.n * s.k / t.yours / 1e12);
    return tira::report("task2 warp_spec_gemm", t, 10.0);
}

bool bench_task3() {
    cuda::stream stream{tira::gpu()};
    const Shape s{1024, 1024, 1024};
    const std::size_t n = static_cast<std::size_t>(s.m) * s.k;
    std::vector<float> h_buf(n);
    auto d_tmp = tira::gpu_buffer<float>(stream, n);
    auto d_ap = tira::gpu_buffer<std::uint8_t>(stream, n / 2);
    auto d_as = tira::gpu_buffer<std::uint8_t>(stream, n / 16);
    auto d_bp = tira::gpu_buffer<std::uint8_t>(stream, n / 2);
    auto d_bs = tira::gpu_buffer<std::uint8_t>(stream, n / 16);
    auto d_want = tira::gpu_buffer<float>(stream, n);
    auto d_got = tira::gpu_buffer<float>(stream, n);
    const float ts = 0.25f;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_floats(h_buf, seed);
            cuda::copy_bytes(stream, h_buf, d_tmp);
            quantize_nvfp4(stream, d_tmp, ts, d_ap, d_as);
            stream.sync();
            fill_floats(h_buf, seed + n);
            cuda::copy_bytes(stream, h_buf, d_tmp);
            quantize_nvfp4(stream, d_tmp, ts, d_bp, d_bs);
            stream.sync();
        },
        [&] { baseline::matmul_nvfp4(stream, s, {d_ap, d_as, ts}, {d_bp, d_bs, ts}, d_want), stream.sync(); },
        [&] { matmul_nvfp4(stream, s, {d_ap, d_as, ts}, {d_bp, d_bs, ts}, d_got), stream.sync(); },
        [&] { return approx_equal(tira::to_host(stream, d_got), tira::to_host(stream, d_want), 1e-4f); },
        7, 563);
    if (t.ok) std::println("  matmul_nvfp4 (prmt+dp4a): {:.1f} TOP/s", 2.0 * s.m * s.n * s.k / t.yours / 1e12);
    return tira::report("task3 matmul_nvfp4", t, 4.0);
}

bool bench_task4() {
    cuda::stream stream{tira::gpu()};
    const Shape s{1024, 1024, 1024};
    const std::size_t n = static_cast<std::size_t>(s.m) * s.k;
    const int kb = s.k / 64;
    std::vector<std::int8_t> h_i8(n);
    std::vector<float> h_sa(static_cast<std::size_t>(s.m) * kb, 0.25f);
    std::vector<float> h_sb(static_cast<std::size_t>(s.n / 64) * kb, 0.5f);
    auto d_a = tira::gpu_buffer<std::int8_t>(stream, n);
    auto d_b = tira::gpu_buffer<std::int8_t>(stream, n);
    auto d_sa = tira::to_gpu(stream, h_sa);
    auto d_sb = tira::to_gpu(stream, h_sb);
    auto d_want = tira::gpu_buffer<float>(stream, n);
    auto d_got = tira::gpu_buffer<float>(stream, n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
#pragma omp parallel for
            for (std::size_t i = 0; i < n; ++i) {
                std::uint64_t x = (seed + i + 1) * 0x9e3779b97f4a7c15ull;
                h_i8[i] = static_cast<std::int8_t>(static_cast<int>((x >> 40) % 61) - 30);
            }
            cuda::copy_bytes(stream, h_i8, d_a);
            stream.sync();
#pragma omp parallel for
            for (std::size_t i = 0; i < n; ++i) {
                std::uint64_t x = (seed + n + i + 1) * 0xbf58476d1ce4e5b9ull;
                h_i8[i] = static_cast<std::int8_t>(static_cast<int>((x >> 40) % 61) - 30);
            }
            cuda::copy_bytes(stream, h_i8, d_b);
            stream.sync();
        },
        [&] { baseline::deepgemm_block_scaled(stream, s, {d_a, d_sa}, {d_b, d_sb}, d_want), stream.sync(); },
        [&] { deepgemm_block_scaled(stream, s, {d_a, d_sa}, {d_b, d_sb}, d_got), stream.sync(); },
        [&] { return approx_equal(tira::to_host(stream, d_got), tira::to_host(stream, d_want), 1e-5f); },
        7, 564);
    if (t.ok) std::println("  deepgemm_block_scaled: {:.1f} TOP/s", 2.0 * s.m * s.n * s.k / t.yours / 1e12);
    return tira::report("task4 deepgemm_promo", t, 15.0);
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_task1}, {"task2", bench_task2}, {"task3", bench_task3}, {"task4", bench_task4}}}
        .run(argc, argv);
}
