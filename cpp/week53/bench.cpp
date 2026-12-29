// Benchmarks for Week 53: Runtime JIT Codegen, Constant-Time Assembly & Function Stitching.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <print>
#include <random>
#include <vector>

#include "tasks.hpp"
#include "tira.hpp"

using namespace w53;

namespace {

bool bench_task1() {
    constexpr std::size_t k = 128;
    constexpr std::size_t reps = 400'000;
    std::vector<float> x_b(k), x_y(k), w(k);
    const float scale = 0.25f, bias = 0.5f;
    JitScaledDot jit(k, scale, bias);
    double sum_b = 0.0, sum_y = 0.0;

    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937 rng(static_cast<std::uint32_t>(seed));
            std::uniform_real_distribution<float> dist(-1.0f, 1.0f);
            for (std::size_t i = 0; i < k; ++i) {
                const float xv = dist(rng);
                x_b[i] = xv;
                x_y[i] = xv;
                w[i] = dist(rng);
            }
        },
        [&] {
            float acc = 0.0f;
            for (std::size_t i = 0; i < reps; ++i) {
                x_b[i & (k - 1)] += 1e-6f;
                acc += baseline::scaled_dot(x_b, w, scale, bias);
            }
            sum_b = acc;
        },
        [&] {
            float acc = 0.0f;
            for (std::size_t i = 0; i < reps; ++i) {
                x_y[i & (k - 1)] += 1e-6f;
                acc += jit(x_y.data(), w.data());
            }
            sum_y = acc;
        },
        [&] { return std::abs(sum_b - sum_y) <= 1e-2 * std::max(1.0, std::abs(sum_b)); }, 9, 531);
    std::println("{:<32} emitted {} bytes of x86-64/AVX2 machine code", "task1 jit_size", jit.code_bytes());
    return tira::report("task1 jit_scaled_dot", r, 2.0);
}

bool bench_task2() {
    const double t = measure_ct_cswap_welch_t(25'000);
    std::vector<std::array<std::uint8_t, 32>> table(64);
    for (std::size_t i = 0; i < table.size(); ++i) table[i].fill(static_cast<std::uint8_t>(i));
    std::array<std::uint8_t, 32> out{};
    const std::uint64_t t0 = tira::asm_util::rdtsc_begin();
    for (std::size_t i = 0; i < 4096; ++i) {
        ct_lookup_32b(table, i & 63u, out);
        tira::keep(out[0]);
    }
    const std::uint64_t t1 = tira::asm_util::rdtsc_end();
    const double cyc = static_cast<double>(t1 - t0) / 4096.0;
    const bool ok = std::isfinite(t) && std::abs(t) < 4.5;
    std::println("{:<32} cswap Welch |t|={:5.2f} (<4.5) | ct_lookup(64x32B)={:5.1f} cyc/call  {}", "task2 consttime",
                 std::abs(t), cyc, ok ? "ok" : "FAIL");
    return ok;
}

bool bench_task3() {
    constexpr std::size_t num_blocks = 65'536;  // 1 MiB
    const std::array<std::uint8_t, 16> key = {0x2b, 0x7e, 0x15, 0x16, 0x28, 0xae, 0xd2, 0xa6,
                                              0xab, 0xf7, 0x15, 0x88, 0x09, 0xcf, 0x4f, 0x3c};
    const std::array<std::uint8_t, 16> h_key = {0x66, 0xe9, 0x4b, 0xd4, 0xef, 0x8a, 0x2c, 0x3b,
                                                0x88, 0x4c, 0xfa, 0x59, 0xca, 0x34, 0x2b, 0x2e};
    const Aes128RoundKeys rk = expand_aes128_key(key);

    std::vector<std::uint8_t> plain(num_blocks * 16), ct_b(num_blocks * 16), ct_y(num_blocks * 16);
    StitchAuthTag tb{}, ty{};
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (std::size_t i = 0; i < plain.size(); i += 8) {
                const std::uint64_t v = rng();
                std::memcpy(plain.data() + i, &v, 8);
            }
        },
        [&] { tb = baseline::aes_ctr_sequential_auth(plain, ct_b, rk, 1, 2, h_key); },
        [&] { ty = aes_ctr_stitch_auth(plain, ct_y, rk, 1, 2, h_key); },
        [&] { return tb == ty && ct_b[0] == ct_y[0] && ct_b.back() == ct_y.back(); }, 9, 533);
    return tira::report("task3 port_stitch", r, 1.15);
}

bool bench_task4() {
    constexpr std::size_t n = 1'048'576;  // 1 MiB x 8 calls (~0.5 ms fast path -> low variance)
    constexpr int calls = 8;
    std::vector<std::uint8_t> in(n), out_b(n), out_y(n);
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (std::size_t i = 0; i < n; i += 8) {
                const std::uint64_t v = rng();
                std::memcpy(in.data() + i, &v, 8);
            }
        },
        [&] {
            for (int c = 0; c < calls; ++c) {
                baseline::gf2_affine_transform(in, out_b, kGfniBitReverseMatrix, static_cast<std::uint8_t>(0x5A + c));
            }
            tira::keep(out_b[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) {
                gf2_affine_transform(in, out_y, kGfniBitReverseMatrix, static_cast<std::uint8_t>(0x5A + c));
            }
            tira::keep(out_y[0]);
        },
        [&] { return out_b == out_y; }, 9, 534);
    std::println("{:<32} active path: {}", "task4 gfni_mode",
                 tira::asm_util::has_gfni() ? "GFNI vgf2p8affineqb" : "AVX2 2-nibble vpshufb LUT");
    return tira::report("task4 gfni_affine", r, 8.0);
}

bool bench_task5() {
    constexpr std::size_t len = 262'144;
    std::vector<char> buf(len + 1, 'x');
    buf[len] = '\0';
    std::size_t sb = 0, sy = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            const std::size_t pos = len - 64 + static_cast<std::size_t>(seed & 63u);
            std::fill(buf.begin() + static_cast<std::ptrdiff_t>(len - 64), buf.end(), 'x');
            buf[pos] = '\0';
        },
        [&] {
            std::size_t acc = 0;
            for (int i = 0; i < 64; ++i) acc += baseline::scalar_strlen(buf.data() + (i & 31));
            sb = acc;
        },
        [&] {
            std::size_t acc = 0;
            for (int i = 0; i < 64; ++i) acc += pagesafe_strlen(buf.data() + (i & 31));
            sy = acc;
        },
        [&] { return sb == sy; }, 9, 535);
    // Also benchmark directly against glibc AVX2 std::strlen for transparency.
    auto r_libc = tira::compare(
        [&] {
            std::size_t acc = 0;
            for (int i = 0; i < 256; ++i) acc += std::strlen(buf.data() + (i & 31));
            tira::keep(acc);
        },
        [&] {
            std::size_t acc = 0;
            for (int i = 0; i < 256; ++i) acc += pagesafe_strlen(buf.data() + (i & 31));
            tira::keep(acc);
        },
        9);
    std::println("{:<32} vs glibc std::strlen: {:.2f}x ({:.2f} ms vs {:.2f} ms)", "task5 vs_glibc_strlen",
                 r_libc.ratio, r_libc.yours * 1e3, r_libc.baseline * 1e3);
    return tira::report("task5 pagesafe_strlen", r, 4.0);
}

bool bench_task6() {
    constexpr std::size_t n = 64;  // small vectors highlight zero-branch IFUNC vs per-call CPUID check
    constexpr std::size_t reps = 3'000'000;
    std::vector<float> a(n), b(n);
    float sb = 0.0f, sy = 0.0f;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937 rng(static_cast<std::uint32_t>(seed));
            std::uniform_real_distribution<float> dist(-1.0f, 1.0f);
            for (std::size_t i = 0; i < n; ++i) a[i] = dist(rng), b[i] = dist(rng);
        },
        [&] {
            float acc = 0.0f;
            for (std::size_t i = 0; i < reps; ++i) acc += baseline::dot_branch_dispatched(a, b);
            sb = acc;
        },
        [&] {
            float acc = 0.0f;
            for (std::size_t i = 0; i < reps; ++i) acc += dot_ifunc(a, b);
            sy = acc;
        },
        [&] { return std::abs(sb - sy) <= 1e-2f * std::max(1.0f, std::abs(sb)); }, 11, 536);
    std::println("{:<32} resolved ISA: {}", "task6 ifunc_isa", active_ifunc_isa());
    return tira::report("task6 ifunc_dot", r, 1.05);
}

bool bench_task7() {
    // Mix of small HFT/RPC packet sizes (1..128 bytes)
    constexpr std::size_t reps = 1'500'000;
    std::array<std::uint8_t, 256> src{}, dst_b{}, dst_y{};
    std::array<std::size_t, 1024> sizes{};
    std::uint64_t chk_b = 0, chk_y = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (auto& b : src) b = static_cast<std::uint8_t>(rng() & 0xFFu);
            for (auto& sz : sizes) sz = 1 + static_cast<std::size_t>(rng() % 128u);
        },
        [&] {
            std::uint64_t acc = 0;
            for (std::size_t i = 0; i < reps; ++i) {
                const std::size_t sz = sizes[i & 1023u];
                baseline::byte_memcpy(dst_b.data(), src.data() + (i & 31u), sz);
                acc += dst_b[sz - 1];
            }
            chk_b = acc;
        },
        [&] {
            std::uint64_t acc = 0;
            for (std::size_t i = 0; i < reps; ++i) {
                const std::size_t sz = sizes[i & 1023u];
                fast_memcpy(dst_y.data(), src.data() + (i & 31u), sz);
                acc += dst_y[sz - 1];
            }
            chk_y = acc;
        },
        [&] { return chk_b == chk_y; }, 9, 537);
    return tira::report("task7 small_memcpy", r, 1.5);
}

bool bench_task8() {
    constexpr std::size_t m = 32, n = 512, k = 256;
    std::vector<float> x(m * k), scale(n), bias(n), y_b(m * n), y_y(m * n);
    std::vector<std::int8_t> w_q(n * k);
    JitQuantizedMlp mlp(k, true);

    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937 rng(static_cast<std::uint32_t>(seed));
            std::uniform_real_distribution<float> fdist(-1.0f, 1.0f);
            std::uniform_int_distribution<int> idist(-127, 127);
            for (auto& v : x) v = fdist(rng);
            for (auto& v : w_q) v = static_cast<std::int8_t>(idist(rng));
            for (auto& v : scale) v = 0.02f;
            for (auto& v : bias) v = 0.1f;
        },
        [&] { baseline::quantized_mlp_forward(m, n, k, true, x, w_q, scale, bias, y_b); },
        [&] { mlp.forward(m, n, x, w_q, scale, bias, y_y); },
        [&] {
            for (std::size_t i = 0; i < y_b.size(); ++i) {
                if (std::abs(y_b[i] - y_y[i]) > 1e-2f) return false;
            }
            return true;
        },
        9, 538);
    std::println("{:<32} JIT MLP microkernel size: {} bytes", "task8 jit_mlp_size", mlp.code_bytes());
    return tira::report("task8 jit_q_mlp", r, 2.5);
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
