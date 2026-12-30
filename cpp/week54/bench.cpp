// Benchmarks for Week 54: PTX, SASS & LLM Register Alchemy.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <print>
#include <random>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w54;

namespace {

std::vector<float> make_floats(std::size_t n, std::uint64_t seed) {
    std::vector<float> v(n);
#pragma omp parallel for
    for (std::size_t i = 0; i < n; ++i) {
        std::uint64_t x = (seed + i + 1) * 0x9e3779b97f4a7c15ull;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ull;
        v[i] = static_cast<float>(static_cast<int>((x >> 32) % 1001) - 500) * 0.005f;
    }
    return v;
}

bool bench_task1() {
    cuda::stream stream{tira::gpu()};
    const int rows = 1 << 18;  // 262,144 rows x 32 floats
    auto d_in = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(rows) * 32);
    auto d_w = tira::gpu_buffer<float>(stream, 32 * 8);
    auto d_b = tira::gpu_buffer<float>(stream, 8);
    auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(rows) * 8);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(rows) * 8);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            const auto in = make_floats(d_in.size(), seed);
            const auto w = make_floats(d_w.size(), seed + 1);
            const auto b = make_floats(d_b.size(), seed + 2);
            cuda::copy_bytes(stream, in, d_in);
            cuda::copy_bytes(stream, w, d_w);
            cuda::copy_bytes(stream, b, d_b);
            stream.sync();
        },
        [&] { baseline::spill_prone_transform(stream, rows, d_in, d_w, d_b, d_want), stream.sync(); },
        [&] { no_spill_transform(stream, rows, d_in, d_w, d_b, d_got), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 97)
                if (std::abs(a[i] - b[i]) > 1e-3f) return false;
            return true;
        },
        9, 541);
    return tira::report("task1 no_spill_transform", t, 1.3);
}

bool bench_task2() {
    cuda::stream stream{tira::gpu()};
    const std::size_t table_n = 14336;  // 56 KB hot lookup table (fits inside Turing/Ampere 64 KB L1)
    const std::size_t n = 1 << 16;      // 64K outputs x 4 streaming channels (~2.5 MB total -> L2 resident, 45x L1!)
    const std::size_t channels = 4;
    auto d_table = tira::gpu_buffer<float>(stream, table_n);
    auto d_idx = tira::gpu_buffer<int>(stream, n);
    auto d_scale = tira::gpu_buffer<float>(stream, n * channels);
    auto d_res = tira::gpu_buffer<float>(stream, n * channels);
    auto d_want = tira::gpu_buffer<float>(stream, n);
    auto d_got = tira::gpu_buffer<float>(stream, n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            const auto table = make_floats(table_n, seed);
            const auto scale = make_floats(n * channels, seed + 1);
            const auto res = make_floats(n * channels, seed + 2);
            std::vector<int> idx(n);
#pragma omp parallel for
            for (std::size_t i = 0; i < n; ++i) {
                std::uint64_t x = (seed + i + 7) * 0x9e3779b97f4a7c15ull;
                idx[i] = static_cast<int>((x >> 20) % table_n);
            }
            cuda::copy_bytes(stream, table, d_table);
            cuda::copy_bytes(stream, idx, d_idx);
            cuda::copy_bytes(stream, scale, d_scale);
            cuda::copy_bytes(stream, res, d_res);
            stream.sync();
        },
        [&] {
            for (int rep = 0; rep < 16; ++rep) baseline::gather_stream(stream, d_table, d_idx, d_scale, d_res, d_want);
            stream.sync();
        },
        [&] {
            for (int rep = 0; rep < 16; ++rep) gather_stream_ptx(stream, d_table, d_idx, d_scale, d_res, d_got);
            stream.sync();
        },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 61)
                if (std::abs(a[i] - b[i]) > 1e-3f * (1.0f + std::abs(b[i]))) return false;
            return true;
        },
        9, 542);
    return tira::report("task2 gather_stream_ptx", t, 1.08);
}

bool bench_task3() {
    cuda::stream stream{tira::gpu()};
    const int group_size = 128;
    const std::size_t num_words = 1 << 22;  // 33.5M INT4 weights -> 64 MB FP16 output
    const std::size_t n = num_words * 8;
    auto d_packed = tira::gpu_buffer<std::uint32_t>(stream, num_words);
    auto d_scales = tira::gpu_buffer<half>(stream, n / group_size);
    auto d_want = tira::gpu_buffer<half>(stream, n);
    auto d_got = tira::gpu_buffer<half>(stream, n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::vector<std::uint32_t> packed(num_words);
            std::vector<half> scales(n / group_size);
#pragma omp parallel for
            for (std::size_t i = 0; i < num_words; ++i)
                packed[i] = static_cast<std::uint32_t>((seed + i) * 0x9e3779b9u);
            for (std::size_t i = 0; i < scales.size(); ++i) scales[i] = __float2half(0.125f);
            cuda::copy_bytes(stream, packed, d_packed);
            cuda::copy_bytes(stream, scales, d_scales);
            stream.sync();
        },
        [&] { baseline::dequant_int4(stream, d_packed, d_scales, d_want, group_size), stream.sync(); },
        [&] { marlin_dequant_int4(stream, d_packed, d_scales, d_got, group_size), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 1021)
                if (__half2float(a[i]) != __half2float(b[i])) return false;
            return true;
        },
        9, 543);
    return tira::report("task3 marlin_dequant_int4", t, 1.30);
}

bool bench_task4() {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = 1 << 18;
    const int iters = 512;
    auto d_in = tira::gpu_buffer<float>(stream, n);
    auto d_want = tira::gpu_buffer<float>(stream, n);
    auto d_got = tira::gpu_buffer<float>(stream, n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            auto in = make_floats(n, seed);
            for (float& x : in) x = -std::abs(x) - 0.5f;
            cuda::copy_bytes(stream, in, d_in);
            stream.sync();
        },
        [&] { baseline::exp2_sfu_iter(stream, d_in, d_want, iters), stream.sync(); },
        [&] { exp2_dual_pipe(stream, d_in, d_got, iters), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 509)
                if (std::abs(a[i] - b[i]) > 1e-3f * (1.0f + std::abs(b[i]))) return false;
            return true;
        },
        9, 544);
    return tira::report("task4 exp2_dual_pipe", t, 1.12);
}

bool bench_task5() {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = 1 << 18;  // 1 MB per array (3 MB total -> L2-resident, exposing 4x LDG/STG issue win!)
    auto d_a = tira::gpu_buffer<float>(stream, n);
    auto d_b = tira::gpu_buffer<float>(stream, n);
    auto d_want = tira::gpu_buffer<float>(stream, n);
    auto d_got = tira::gpu_buffer<float>(stream, n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            const auto a = make_floats(n, seed), b = make_floats(n, seed + 1);
            cuda::copy_bytes(stream, a, d_a);
            cuda::copy_bytes(stream, b, d_b);
            stream.sync();
        },
        [&] {
            for (int rep = 0; rep < 64; ++rep) baseline::scalar_axpby(stream, 1.5f, d_a, -0.5f, d_b, d_want);
            stream.sync();
        },
        [&] {
            for (int rep = 0; rep < 64; ++rep) vec128_axpby(stream, 1.5f, d_a, -0.5f, d_b, d_got);
            stream.sync();
        },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 1021)
                if (std::abs(a[i] - b[i]) > 1e-4f) return false;
            return true;
        },
        9, 545);
    return tira::report("task5 vec128_axpby", t, 1.20);
}

bool bench_task6() {
    cuda::stream stream{tira::gpu()};
    const std::size_t n = 1 << 21;
    const int num_bins = 32;
    auto d_keys = tira::gpu_buffer<int>(stream, n);
    auto d_vals = tira::gpu_buffer<int>(stream, n);
    auto d_want = tira::gpu_buffer<int>(stream, num_bins);
    auto d_got = tira::gpu_buffer<int>(stream, num_bins);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::vector<int> keys(n), vals(n);
#pragma omp parallel for
            for (std::size_t i = 0; i < n; ++i) {
                std::uint64_t x = (seed + i + 3) * 0x9e3779b97f4a7c15ull;
                keys[i] = static_cast<int>((x >> 32) & 3u);  // heavy contention on 4 hot keys
                vals[i] = 1;
            }
            cuda::copy_bytes(stream, keys, d_keys);
            cuda::copy_bytes(stream, vals, d_vals);
            stream.sync();
        },
        [&] {
            cudaMemsetAsync(d_want.data(), 0, num_bins * sizeof(int), stream.get());
            baseline::naive_aggregate(stream, d_keys, d_vals, d_want);
            stream.sync();
        },
        [&] {
            cudaMemsetAsync(d_got.data(), 0, num_bins * sizeof(int), stream.get());
            warp_match_aggregate(stream, d_keys, d_vals, d_got);
            stream.sync();
        },
        [&] { return tira::to_host(stream, d_got) == tira::to_host(stream, d_want); },
        9, 546);
    return tira::report("task6 warp_match_aggregate", t, 2.0);
}

bool bench_task7() {
    cuda::stream stream{tira::gpu()};
    const int rows = 4096, k = 4096;
    auto d_mat = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(rows) * k);
    auto d_w = tira::gpu_buffer<float>(stream, k);
    auto d_b = tira::gpu_buffer<float>(stream, rows);
    auto d_want = tira::gpu_buffer<float>(stream, rows);
    auto d_got = tira::gpu_buffer<float>(stream, rows);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            const auto mat = make_floats(d_mat.size(), seed);
            const auto w = make_floats(k, seed + 1);
            const auto b = make_floats(rows, seed + 2);
            cuda::copy_bytes(stream, mat, d_mat);
            cuda::copy_bytes(stream, w, d_w);
            cuda::copy_bytes(stream, b, d_b);
            stream.sync();
        },
        [&] { baseline::divergent_batched_dot(stream, rows, k, d_mat, d_w, d_b, d_want), stream.sync(); },
        [&] { uniform_batched_dot(stream, rows, k, d_mat, d_w, d_b, d_got), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 17)
                if (std::abs(a[i] - b[i]) > 1e-2f) return false;
            return true;
        },
        9, 547);
    return tira::report("task7 uniform_batched_dot", t, 3.0);
}

bool bench_task8() {
    cuda::stream stream{tira::gpu()};
    const int num_producers = 8, items_per_thread = 512, ring_cap = 1024;
    const std::size_t total = static_cast<std::size_t>(num_producers) * 32 * items_per_thread;
    auto d_want = tira::gpu_buffer<std::uint32_t>(stream, total);
    auto d_got = tira::gpu_buffer<std::uint32_t>(stream, total);

    auto t = tira::compare_fresh(
        [&](std::uint64_t) {},
        [&] { baseline::naive_queue_roundtrip(stream, num_producers, items_per_thread, ring_cap, d_want); },
        [&] { gpu_queue_roundtrip(stream, num_producers, items_per_thread, ring_cap, d_got); },
        [&] {
            auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            std::ranges::sort(a);
            std::ranges::sort(b);
            return a == b;
        },
        7, 548);
    return tira::report("task8 gpu_queue_roundtrip", t, 1.15);
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_task1},
                             {"task2", bench_task2},
                             {"task3", bench_task3},
                             {"task4", bench_task4},
                             {"task5", bench_task5},
                             {"task6", bench_task6},
                             {"task7", bench_task7},
                             {"task8", bench_task8}}}
        .run(argc, argv);
}
