// Benchmarks for Week 55: CUTLASS-Grade PTX Tensor Core Engines.
#include <cmath>
#include <cstdint>
#include <print>
#include <vector>

#include "gpu.hpp"
#include "ptx_mma.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w55;

namespace {

void fill_halves(std::vector<half>& v, std::uint64_t seed) {
#pragma omp parallel for
    for (std::size_t i = 0; i < v.size(); ++i) {
        std::uint64_t x = (seed + i + 1) * 0x9e3779b97f4a7c15ull;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ull;
        const float val = static_cast<float>(static_cast<int>((x >> 32) % 7) - 3);
        v[i] = __float2half(val);
    }
}

template <class BaseFn, class YoursFn>
bool bench_gemm(const char* name, Shape s, BaseFn base_fn, YoursFn yours_fn, int rounds, std::uint64_t salt,
                double goal) {
    cuda::stream stream{tira::gpu()};
    std::vector<half> ha(static_cast<std::size_t>(s.m) * s.k), hb(static_cast<std::size_t>(s.k) * s.n);
    auto d_a = tira::gpu_buffer<half>(stream, ha.size());
    auto d_b = tira::gpu_buffer<half>(stream, hb.size());
    auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_halves(ha, seed);
            fill_halves(hb, seed + 1000);
            cuda::copy_bytes(stream, ha, d_a);
            cuda::copy_bytes(stream, hb, d_b);
            stream.sync();
        },
        [&] { base_fn(stream, s, span<const half>(d_a), span<const half>(d_b), span<float>(d_want)), stream.sync(); },
        [&] { yours_fn(stream, s, span<const half>(d_a), span<const half>(d_b), span<float>(d_got)), stream.sync(); },
        [&] { return tira::to_host(stream, d_got) == tira::to_host(stream, d_want); }, rounds, salt);
    if (t.ok) {
        const double tflops = 2.0 * s.m * s.n * s.k / t.yours / 1e12;
        std::println("  {:.2f} TFLOP/s", tflops);
    }
    return tira::report(name, t, goal);
}

bool bench_task1() { return bench_gemm("task1 gemm_mma_sync", {1024, 1024, 1024}, baseline::gemm_naive, gemm_mma_sync, 7, 551, 2.5); }
bool bench_task2() { return bench_gemm("task2 gemm_ldmatrix", {2048, 2048, 2048}, gemm_mma_sync, gemm_ldmatrix, 7, 552, 2.5); }
bool bench_task3() { return bench_gemm("task3 gemm_xor_swizzle", {2048, 2048, 2048}, baseline::gemm_unswizzled_smem, gemm_xor_swizzle, 9, 553, 1.05); }
bool bench_task4() { return bench_gemm("task4 gemm_cp_async", {2048, 2048, 2048}, baseline::gemm_unswizzled_smem, gemm_cp_async, 9, 554, 1.10); }

bool bench_task5() {
    cuda::stream stream{tira::gpu()};
    const Shape s{1024, 1024, 1024};
    const int nblk = s.k / 32;
    auto d_av = tira::gpu_buffer<std::uint8_t>(stream, static_cast<std::size_t>(s.m) * s.k);
    auto d_bv = tira::gpu_buffer<std::uint8_t>(stream, static_cast<std::size_t>(s.n) * s.k);
    auto d_sa = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * nblk);
    auto d_sb = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.n) * nblk);
    auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::vector<std::uint8_t> av(d_av.size(), 0x38), bv(d_bv.size(), 0x38);
            for (std::size_t i = 0; i < av.size(); i += 13) av[i] = static_cast<std::uint8_t>(0x30 + ((seed + i) & 7));
            std::vector<float> sa(d_sa.size(), 0.5f), sb(d_sb.size(), 0.5f);
            cuda::copy_bytes(stream, av, d_av);
            cuda::copy_bytes(stream, bv, d_bv);
            cuda::copy_bytes(stream, sa, d_sa);
            cuda::copy_bytes(stream, sb, d_sb);
            stream.sync();
        },
        [&] { baseline::gemm_fp8_naive(stream, s, {d_av, d_sa}, {d_bv, d_sb}, d_want), stream.sync(); },
        [&] { gemm_fp8_block_scaled(stream, s, {d_av, d_sa}, {d_bv, d_sb}, d_got), stream.sync(); },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 509)
                if (std::abs(a[i] - b[i]) > 1e-2f * (1.0f + std::abs(b[i]))) return false;
            return true;
        },
        7, 555);
    return tira::report("task5 gemm_fp8_block_scaled", t, 5.0);
}

bool bench_task6() {
    cuda::stream stream{tira::gpu()};
    const Shape s{16, 4096, 4096};  // Skinny LLM decode shape!
    const int words_k = s.k / 8, groups_k = s.k / 128;
    auto d_a = tira::gpu_buffer<half>(stream, static_cast<std::size_t>(s.m) * s.k);
    auto d_bq = tira::gpu_buffer<std::uint32_t>(stream, static_cast<std::size_t>(s.n) * words_k);
    auto d_sc = tira::gpu_buffer<half>(stream, static_cast<std::size_t>(s.n) * groups_k);
    auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::vector<half> ha(d_a.size());
            fill_halves(ha, seed);
            std::vector<std::uint32_t> bq(d_bq.size(), static_cast<std::uint32_t>(seed ^ 0x76543210u));
            std::vector<half> sc(d_sc.size(), __float2half(0.25f));
            cuda::copy_bytes(stream, ha, d_a);
            cuda::copy_bytes(stream, bq, d_bq);
            cuda::copy_bytes(stream, sc, d_sc);
            stream.sync();
        },
        [&] { baseline::gemm_w4a16_naive(stream, s, d_a, d_bq, d_sc, d_want), stream.sync(); },
        [&] { gemm_marlin_w4a16(stream, s, d_a, d_bq, d_sc, d_got), stream.sync(); },
        [&] { return tira::to_host(stream, d_got) == tira::to_host(stream, d_want); }, 9, 556);
    return tira::report("task6 gemm_marlin_w4a16 (M=16)", t, 8.0);
}

bool bench_task7() {
    cuda::stream stream{tira::gpu()};
    const int num_experts = 32, n = 1024, k = 1024;
    std::vector<int> offsets(static_cast<std::size_t>(num_experts + 1), 0);
    for (int e = 0; e < num_experts; ++e) offsets[static_cast<std::size_t>(e + 1)] = (e + 1) * 32;
    const int total_m = offsets.back();
    auto d_a = tira::gpu_buffer<half>(stream, static_cast<std::size_t>(total_m) * k);
    auto d_b = tira::gpu_buffer<half>(stream, static_cast<std::size_t>(num_experts) * k * n);
    auto d_off = tira::to_gpu(stream, offsets);
    auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(total_m) * n);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(total_m) * n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::vector<half> ha(d_a.size()), hb(d_b.size());
            fill_halves(ha, seed);
            fill_halves(hb, seed + 1);
            cuda::copy_bytes(stream, ha, d_a);
            cuda::copy_bytes(stream, hb, d_b);
            stream.sync();
        },
        [&] { baseline::moe_per_expert_launches(stream, num_experts, total_m, n, k, d_a, d_b, d_off, d_want), stream.sync(); },
        [&] { moe_grouped_gemm(stream, num_experts, total_m, n, k, d_a, d_b, d_off, d_got), stream.sync(); },
        [&] { return tira::to_host(stream, d_got) == tira::to_host(stream, d_want); }, 7, 557);
    return tira::report("task7 moe_grouped_gemm (32 exp)", t, 10.0);
}

bool bench_task8() {
    cuda::stream stream{tira::gpu()};
    const Shape s{64, 256, 4096};  // Skinny 4-tile shape where data-parallel leaves 26/30 SMs idle!
    auto d_a = tira::gpu_buffer<half>(stream, static_cast<std::size_t>(s.m) * s.k);
    auto d_bg = tira::gpu_buffer<half>(stream, static_cast<std::size_t>(s.k) * s.n);
    auto d_bu = tira::gpu_buffer<half>(stream, static_cast<std::size_t>(s.k) * s.n);
    auto d_bias_g = tira::to_gpu(stream, std::vector<float>(s.n, 0.1f));
    auto d_bias_u = tira::to_gpu(stream, std::vector<float>(s.n, 0.2f));
    auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::vector<half> ha(d_a.size(), __float2half(0.05f));
            std::vector<half> hbg(d_bg.size(), __float2half(0.05f));
            std::vector<half> hbu(d_bu.size(), __float2half(0.05f));
            for (std::size_t i = 0; i < ha.size(); i += 97) ha[i] = __float2half((seed & 1) ? 0.1f : -0.1f);
            cuda::copy_bytes(stream, ha, d_a);
            cuda::copy_bytes(stream, hbg, d_bg);
            cuda::copy_bytes(stream, hbu, d_bu);
            stream.sync();
        },
        [&] { baseline::gemm_dp_swiglu_unfused(stream, s, d_a, d_bg, d_bu, d_bias_g, d_bias_u, d_want); },
        [&] { gemm_streamk_swiglu(stream, s, d_a, d_bg, d_bu, d_bias_g, d_bias_u, d_got); },
        [&] {
            const auto a = tira::to_host(stream, d_got), b = tira::to_host(stream, d_want);
            for (std::size_t i = 0; i < a.size(); i += 61)
                if (std::abs(a[i] - b[i]) > 1e-2f * (1.0f + std::abs(b[i]))) return false;
            return true;
        },
        9, 558);
    return tira::report("task8 gemm_streamk_swiglu", t, 3.0);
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
