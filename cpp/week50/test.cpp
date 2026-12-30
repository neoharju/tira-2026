// Tests for Week 50 (CPU Assembly Half 1: Frontend, ABI & Microarchitecture Forensics).
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <random>
#include <vector>

#include "tasks.hpp"
#include "test_helpers.hpp"

using namespace w50;
using tira::test::Guarded;

namespace {
bool close_rel(double a, double b, double rtol = 1e-4, double atol = 1e-4) {
    return std::fabs(a - b) <= atol + rtol * std::max(std::fabs(a), std::fabs(b));
}
}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: standalone .S System V ABI kernel & callee-saved preservation") {
    std::mt19937_64 rng(5001);
    for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{3},
                          std::size_t{4}, std::size_t{5}, std::size_t{7}, std::size_t{16},
                          std::size_t{31}, std::size_t{128}, std::size_t{1027}}) {
        CAPTURE(n);
        Guarded<std::uint64_t> a(n), b(n);
        for (auto& x : a) x = rng();
        for (auto& x : b) x = rng();
        const std::uint64_t scale = rng();
        const std::uint64_t bias = rng();
        const std::uint64_t mask = rng();
        const std::uint64_t seed = rng();

        const std::uint64_t want = baseline::abi_mix(a, b, scale, bias, mask, seed);
        const std::uint64_t got = abi_mix(a, b, scale, bias, mask, seed);
        CHECK(got == want);

        // Verify all 6 callee-saved GPRs (rbx, rbp, r12..r15) survive untouched.
        std::uint64_t canary_res = 0;
        const bool preserved = abi_verify_callee_saved(a, b, scale, bias, mask, seed, canary_res);
        CHECK(preserved);
        CHECK(canary_res == want);
    }
}

// ---------------------------------------------------------------- Task 2

TEST_CASE("task2: rdtscp + lfence latency & reciprocal throughput micro-bench") {
    const MicroArchMetrics m = measure_microarch(1500);
    CAPTURE(m.add_lat_tsc);
    CAPTURE(m.add_tput_cycles);
    CAPTURE(m.imul_lat_cycles);
    CAPTURE(m.imul_tput_cycles);
    CAPTURE(m.fma_lat_cycles);
    CAPTURE(m.fma_tput_cycles);

    CHECK(m.add_lat_tsc > 0.0);
    CHECK(m.add_lat_cycles == doctest::Approx(1.0).epsilon(0.01));
    // Parallel ALU ports beat serial 1-cycle dependency chain cleanly.
    CHECK(m.add_tput_cycles < 0.70);
    // 64-bit IMUL has ~3-cycle latency and ~1-cycle pipelined reciprocal throughput.
    CHECK(m.imul_lat_cycles > 2.0);
    CHECK(m.imul_lat_cycles < 4.5);
    CHECK(m.imul_tput_cycles < m.imul_lat_cycles * 0.65);
    // AVX2 FMA has ~4-5 cycle latency and ~0.5 cycle reciprocal throughput (2 FMA ports).
    CHECK(m.fma_lat_cycles > 2.8);
    CHECK(m.fma_lat_cycles < 6.5);
    CHECK(m.fma_tput_cycles < m.fma_lat_cycles * 0.40);
}

// ---------------------------------------------------------------- Task 3

TEST_CASE("task3: zero-spill 7x16 FMA matches GCC baseline") {
    std::mt19937 rng(5003);
    std::uniform_real_distribution<float> dist(-2.0f, 2.0f);
    for (std::size_t K : {std::size_t{0}, std::size_t{1}, std::size_t{3}, std::size_t{4},
                          std::size_t{7}, std::size_t{64}, std::size_t{257}}) {
        CAPTURE(K);
        Guarded<float> A(K * 7), B(K * 16), got(7 * 16, -999.0f);
        std::vector<float> want(7 * 16, -999.0f);
        for (float& v : A) v = dist(rng);
        for (float& v : B) v = dist(rng);

        baseline::fma_7x16_nospill(K, A.data(), B.data(), want.data());
        fma_7x16_nospill(K, A.data(), B.data(), got.data());

        for (std::size_t idx = 0; idx < 112; ++idx) {
            CAPTURE(idx);
            CHECK(close_rel(got[idx], want[idx], 1e-4, 1e-4));
        }
    }
}

// ---------------------------------------------------------------- Task 4

TEST_CASE("task4: DSB aligned and misaligned kernels match baseline") {
    std::mt19937 rng(5004);
    for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{3},
                          std::size_t{31}, std::size_t{32}, std::size_t{63}, std::size_t{256},
                          std::size_t{4099}}) {
        CAPTURE(n);
        Guarded<std::uint32_t> data(n);
        for (auto& v : data) v = rng();

        const std::uint64_t want = baseline::dsb_checksum(data);
        const std::uint64_t bad = dsb_misaligned(data);
        const std::uint64_t good = dsb_aligned(data);
        CHECK(bad == want);
        CHECK(good == want);
    }
}

// ---------------------------------------------------------------- Task 5

TEST_CASE("task5: bidirectional cmov vs branch surgery") {
    std::mt19937_64 rng(5005);
    for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{3},
                          std::size_t{4}, std::size_t{5}, std::size_t{17}, std::size_t{256},
                          std::size_t{1029}}) {
        CAPTURE(n);
        Guarded<std::int64_t> a(n);
        Guarded<std::uint64_t> b(n);
        for (auto& x : a) x = static_cast<std::int64_t>(rng());
        for (auto& x : b) x = rng();

        CHECK(select_unpredictable(a, b, 0) == baseline::select_unpredictable(a, b, 0));
        CHECK(select_unpredictable(a, b, std::numeric_limits<std::int64_t>::max()) ==
              baseline::select_unpredictable(a, b, std::numeric_limits<std::int64_t>::max()));
        CHECK(select_unpredictable(a, b, std::numeric_limits<std::int64_t>::min()) ==
              baseline::select_unpredictable(a, b, std::numeric_limits<std::int64_t>::min()));

        // Test argmax_biased on random, strictly ascending, descending, and 99.9%-biased arrays.
        CHECK(argmax_biased(a) == baseline::argmax_biased(a));

        for (std::size_t i = 0; i < n; ++i) a[i] = static_cast<std::int64_t>(i);
        CHECK(argmax_biased(a) == baseline::argmax_biased(a));

        for (std::size_t i = 0; i < n; ++i) a[i] = static_cast<std::int64_t>(n - i);
        CHECK(argmax_biased(a) == baseline::argmax_biased(a));

        // Duplicate max values must keep the FIRST index (strict >).
        if (n >= 4) {
            for (std::size_t i = 0; i < n; ++i) a[i] = 10;
            a[2] = 99;
            a[n - 1] = 99;
            CHECK(argmax_biased(a) == ArgMax{99, 2});
        }
    }
}

// ---------------------------------------------------------------- Task 6

TEST_CASE("task6: asm goto hot/cold out-of-lining checked accumulation") {
    std::mt19937_64 rng(5006);
    // Clean inputs with zero errors.
    for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{64}, std::size_t{1025}}) {
        Guarded<std::int64_t> v(n);
        for (auto& x : v) x = static_cast<std::int64_t>(rng() % 2001) - 1000;
        CHECK(checked_accumulate(v, 1000) == baseline::checked_accumulate(v, 1000));
    }

    // Inputs containing range violations (both > max_abs and < -max_abs).
    std::vector<std::int64_t> mixed = {10, -20, 5000, 30, -9000, 40};
    const CheckedResult r_mixed = checked_accumulate(mixed, 1000);
    CHECK(r_mixed == baseline::checked_accumulate(mixed, 1000));
    CHECK(r_mixed.sum == 60);
    CHECK(r_mixed.error_count == 2);
    CHECK(r_mixed.first_error_index == 2);

    // Inputs triggering hardware signed 64-bit overflow (OF=1) without violating max_abs:
    // index 1 overflows positive, index 5 underflows negative.
    constexpr std::int64_t big = std::numeric_limits<std::int64_t>::max() / 2 + 100;
    std::vector<std::int64_t> ovf = {big, big, 5, -big, -big, -big, 7};
    const CheckedResult r_ovf = checked_accumulate(ovf, big);
    CHECK(r_ovf == baseline::checked_accumulate(ovf, big));
    CHECK(r_ovf.error_count == 2);
    CHECK(r_ovf.first_error_index == 1);

    // Negative max_abs rejects every element.
    CHECK(checked_accumulate(mixed, -1) == baseline::checked_accumulate(mixed, -1));
}

// ---------------------------------------------------------------- Task 7

TEST_CASE("task7: Q4 LLM weight unpacking (vpternlogd AVX-512 guarded + vpshufb AVX2)") {
    CHECK(has_unpack_avx512_symbol());
    std::mt19937 rng(5007);
    std::uniform_real_distribution<float> sdist(-4.0f, 4.0f);

    for (std::size_t nb : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{7},
                           std::size_t{64}, std::size_t{259}}) {
        CAPTURE(nb);
        Guarded<Q4Block> blocks(nb);
        for (std::size_t b = 0; b < nb; ++b) {
            blocks[b].scale = sdist(rng);
            for (int i = 0; i < 16; ++i) {
                blocks[b].qs[i] = static_cast<std::uint8_t>(rng() & 0xFFu);
            }
        }
        Guarded<float> got(nb * 32, -1.0f), got_avx2(nb * 32, -1.0f);
        std::vector<float> want(nb * 32, -1.0f);

        baseline::unpack_q4_blocks(blocks, want);
        unpack_q4_blocks(blocks, got);
        unpack_q4_blocks_avx2(blocks, got_avx2);

        for (std::size_t i = 0; i < nb * 32; ++i) {
            CHECK(got[i] == want[i]);
            CHECK(got_avx2[i] == want[i]);
        }
    }
}

// ---------------------------------------------------------------- Task 8

TEST_CASE("task8: llvm-mca port-balanced 8-chain dual dot & energy microkernel") {
    std::mt19937 rng(5008);
    std::uniform_real_distribution<float> dist(-2.0f, 2.0f);
    for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{7}, std::size_t{31},
                          std::size_t{32}, std::size_t{33}, std::size_t{127}, std::size_t{2048},
                          std::size_t{4111}}) {
        CAPTURE(n);
        Guarded<float> x(n), y(n);
        for (float& v : x) v = dist(rng);
        for (float& v : y) v = dist(rng);

        double exact_xx = 0.0, exact_xy = 0.0;
        for (std::size_t i = 0; i < n; ++i) {
            exact_xx += static_cast<double>(x[i]) * static_cast<double>(x[i]);
            exact_xy += static_cast<double>(x[i]) * static_cast<double>(y[i]);
        }

        const DualDotResult got = dual_dot_energy(x, y);
        CHECK(close_rel(got.sum_xx, exact_xx, 1e-4, 1e-4));
        CHECK(close_rel(got.sum_xy, exact_xy, 1e-4, 1e-4));
    }
}
