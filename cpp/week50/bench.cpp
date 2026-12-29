// Benchmarks for Week 50 (CPU Assembly Half 1).
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <print>
#include <random>
#include <vector>

#include "tasks.hpp"
#include "tira.hpp"

using namespace w50;

namespace {

struct FastRng {
    std::uint64_t s;
    explicit FastRng(std::uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ULL + 1ULL) {}
    std::uint64_t operator()() {
        s ^= s >> 12;
        s ^= s << 25;
        s ^= s >> 27;
        return s * 0x2545F4914F6CDD1DULL;
    }
};

bool bench_task1() {
    const std::size_t n = 4096;
    const int calls = 800;
    std::vector<std::uint64_t> a(n), b(n);
    std::uint64_t scale = 0, bias = 0, mask = 0, seed = 0, want = 0, got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            FastRng rng(s);
            for (auto& x : a) x = rng();
            for (auto& x : b) x = rng();
            scale = rng();
            bias = rng();
            mask = rng();
            seed = rng();
        },
        [&] {
            std::uint64_t acc = 0;
            for (int c = 0; c < calls; ++c) acc ^= baseline::abi_mix(a, b, scale, bias, mask, seed + static_cast<std::uint64_t>(c));
            want = acc;
        },
        [&] {
            std::uint64_t acc = 0;
            for (int c = 0; c < calls; ++c) acc ^= abi_mix(a, b, scale, bias, mask, seed + static_cast<std::uint64_t>(c));
            got = acc;
        },
        [&] { return got == want; }, 9, 501);
    return tira::report("task1 abi_mix (.S mulx 4x)", t, 1.25);
}

bool bench_task2() {
    const MicroArchMetrics m = measure_microarch(4000);
    std::println("task2 rdtscp microarch           ADD lat={:.2f} tput={:.2f} | IMUL lat={:.2f} tput={:.2f} | FMA lat={:.2f} tput={:.2f} cyc/op  ok",
                 m.add_lat_cycles, m.add_tput_cycles, m.imul_lat_cycles, m.imul_tput_cycles,
                 m.fma_lat_cycles, m.fma_tput_cycles);
    return m.imul_lat_cycles > 2.0 && m.fma_lat_cycles > 2.8 && m.fma_tput_cycles < m.fma_lat_cycles * 0.4;
}

bool bench_task3() {
    const std::size_t K = 512;
    const int calls = 1200;
    std::vector<float> A(K * 7), B(K * 16), want(112), got(112);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> dist(-1.5f, 1.5f);
            for (float& v : A) v = dist(rng);
            for (float& v : B) v = dist(rng);
        },
        [&] {
            for (int c = 0; c < calls; ++c) baseline::fma_7x16_nospill(K, A.data(), B.data(), want.data());
            tira::keep(want[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) fma_7x16_nospill(K, A.data(), B.data(), got.data());
            tira::keep(got[0]);
        },
        [&] {
            for (std::size_t i = 0; i < 112; ++i)
                if (std::fabs(got[i] - want[i]) > 1e-2f * std::max(1.0f, std::fabs(want[i]))) return false;
            return true;
        },
        9, 503);
    return tira::report("task3 spill-free 7x16 FMA", t, 1.08);
}

bool bench_task4() {
    const std::size_t n = 4096;  // 16 KB fits cleanly in L1d so DSB frontend dominates
    const int calls = 4000;
    std::vector<std::uint32_t> data(n);
    std::uint64_t want = 0, got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            FastRng rng(s);
            for (auto& v : data) v = static_cast<std::uint32_t>(rng());
        },
        [&] {
            std::uint64_t acc = 0;
            for (int c = 0; c < calls; ++c) acc ^= dsb_misaligned(data);
            want = acc;
        },
        [&] {
            std::uint64_t acc = 0;
            for (int c = 0; c < calls; ++c) acc ^= dsb_aligned(data);
            got = acc;
        },
        [&] { return got == want; }, 9, 504);
    return tira::report("task4 DSB aligned vs misalign", t, 1.15);
}

bool bench_task5() {
    const std::size_t n = 16384;
    const int calls = 80;
    std::vector<std::int64_t> a(n);
    std::vector<std::uint64_t> b(n);
    std::uint64_t want_a = 0, got_a = 0;

    auto t_a = tira::compare_fresh(
        [&](std::uint64_t s) {
            FastRng rng(s);
            for (auto& x : a) x = static_cast<std::int64_t>(rng());  // 50% > 0, 50% <= 0
            for (auto& x : b) x = rng();
        },
        [&] {
            std::uint64_t acc = 0;
            for (int c = 0; c < calls; ++c) acc ^= baseline::select_unpredictable(a, b, 0);
            want_a = acc;
        },
        [&] {
            std::uint64_t acc = 0;
            for (int c = 0; c < calls; ++c) acc ^= select_unpredictable(a, b, 0);
            got_a = acc;
        },
        [&] { return got_a == want_a; }, 9, 5051);
    const bool ok_a = tira::report("task5A cmov on 50/50 entropy", t_a, 2.0);

    // Part B: 99.9%-biased running argmax (starts near max, rare new highs).
    const std::size_t nb = 65536;
    const int calls_b = 100;
    std::vector<std::int64_t> arr(nb);
    ArgMax want_b{}, got_b{};
    auto t_b = tira::compare_fresh(
        [&](std::uint64_t s) {
            FastRng rng(s);
            for (std::size_t i = 0; i < nb; ++i) {
                arr[i] = static_cast<std::int64_t>(rng() % 1'000'000);
            }
            arr[0] = 999'000;
            for (std::size_t i = 1000; i < nb; i += 4096) arr[i] = 999'000 + static_cast<std::int64_t>(i);
        },
        [&] {
            ArgMax r{};
            for (int c = 0; c < calls_b; ++c) r = baseline::argmax_biased(arr);
            want_b = r;
        },
        [&] {
            ArgMax r{};
            for (int c = 0; c < calls_b; ++c) r = argmax_biased(arr);
            got_b = r;
        },
        [&] { return got_b == want_b; }, 9, 5052);
    const bool ok_b = tira::report("task5B branch on 99.9% biased", t_b, 1.5);
    return ok_a && ok_b;
}

bool bench_task6() {
    const std::size_t n = 32768;
    const int calls = 300;
    std::vector<std::int64_t> v(n);
    CheckedResult want{}, got{};
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            FastRng rng(s);
            for (auto& x : v) x = static_cast<std::int64_t>(rng() % 2001) - 1000;
            v[n / 2] = 50000;  // 1 rare error out of 32768 elements
        },
        [&] {
            CheckedResult r{};
            for (int c = 0; c < calls; ++c) r = baseline::checked_accumulate(v, 10000);
            want = r;
        },
        [&] {
            CheckedResult r{};
            for (int c = 0; c < calls; ++c) r = checked_accumulate(v, 10000);
            got = r;
        },
        [&] { return got == want; }, 9, 506);
    return tira::report("task6 asm goto .subsection 1", t, 1.1);
}

bool bench_task7() {
    const std::size_t nb = 1024;  // 32768 weights (128 KB output)
    const int calls = 400;
    std::vector<Q4Block> blocks(nb);
    std::vector<float> want(nb * 32), got(nb * 32);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            FastRng rng(s);
            for (auto& blk : blocks) {
                blk.scale = 0.01f * static_cast<float>((rng() % 200) + 1);
                for (auto& byte : blk.qs) byte = static_cast<std::uint8_t>(rng() & 0xFFu);
            }
        },
        [&] {
            for (int c = 0; c < calls; ++c) baseline::unpack_q4_blocks(blocks, want);
            tira::keep(want[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) unpack_q4_blocks(blocks, got);
            tira::keep(got[0]);
        },
        [&] { return got == want; }, 9, 507);
    return tira::report("task7 Q4 unpack (vpshufb/.S)", t, 1.4);
}

bool bench_task8() {
    const std::size_t n = 4096;  // 16 KB x 2 fits in L1d -> pure FMA/load port roofline!
    const int calls = 8000;
    std::vector<float> x(n), y(n);
    DualDotResult want{}, got{};
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> dist(-1.0f, 1.0f);
            for (float& v : x) v = dist(rng);
            for (float& v : y) v = dist(rng);
        },
        [&] {
            double xx = 0.0, xy = 0.0;
            for (int c = 0; c < calls; ++c) {
                const auto r = baseline::dual_dot_energy(x, y);
                xx += r.sum_xx;
                xy += r.sum_xy;
            }
            want = {xx, xy};
        },
        [&] {
            double xx = 0.0, xy = 0.0;
            for (int c = 0; c < calls; ++c) {
                const auto r = dual_dot_energy(x, y);
                xx += r.sum_xx;
                xy += r.sum_xy;
            }
            got = {xx, xy};
        },
        [&] {
            return std::fabs(got.sum_xx - want.sum_xx) <= 1e-2 * std::max(1.0, std::fabs(want.sum_xx)) &&
                   std::fabs(got.sum_xy - want.sum_xy) <= 1e-2 * std::max(1.0, std::fabs(want.sum_xy));
        },
        9, 508);
    return tira::report("task8 llvm-mca 8-chain FMA", t, 4.0);
}

}  // namespace

int main(int argc, char** argv) {
    tira::Benchmarks b{{{"task1", bench_task1},
                        {"task2", bench_task2},
                        {"task3", bench_task3},
                        {"task4", bench_task4},
                        {"task5", bench_task5},
                        {"task6", bench_task6},
                        {"task7", bench_task7},
                        {"task8", bench_task8}}};
    return b.run(argc, argv);
}
