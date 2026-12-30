// Tests for Week 55: CUTLASS-Grade PTX Tensor Core Engines.
#include <doctest/doctest.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <random>
#include <string>
#include <vector>

#include "gpu.hpp"
#include "ptx_mma.hpp"
#include "tasks.hpp"

using namespace w55;

namespace {

using Rng = std::mt19937_64;

std::vector<half> rand_int_halves(std::size_t n, int bound, Rng& rng) {
    std::vector<half> v(n);
    for (half& x : v) {
        const int val = static_cast<int>(rng() % static_cast<unsigned>(2 * bound + 1)) - bound;
        x = __float2half(static_cast<float>(val));
    }
    return v;
}

std::vector<float> host_gemm(Shape s, const std::vector<half>& a, const std::vector<half>& b) {
    std::vector<float> c(static_cast<std::size_t>(s.m) * static_cast<std::size_t>(s.n), 0.0f);
#pragma omp parallel for
    for (int i = 0; i < s.m; ++i) {
        for (int k = 0; k < s.k; ++k) {
            const float av = __half2float(a[static_cast<std::size_t>(i) * s.k + k]);
            for (int j = 0; j < s.n; ++j) {
                c[static_cast<std::size_t>(i) * s.n + j] +=
                    av * __half2float(b[static_cast<std::size_t>(k) * s.n + j]);
            }
        }
    }
    return c;
}

std::string diff_exact(const std::vector<float>& got, const std::vector<float>& want, int n) {
    for (std::size_t i = 0; i < want.size(); ++i) {
        if (got[i] != want[i]) {
            return "mismatch at (" + std::to_string(i / static_cast<std::size_t>(n)) + "," +
                   std::to_string(i % static_cast<std::size_t>(n)) + "): got " + std::to_string(got[i]) +
                   " want " + std::to_string(want[i]);
        }
    }
    return "";
}

template <class Fn>
void check_gemm_fn(Fn fn, std::vector<Shape> shapes, std::uint64_t seed) {
    cuda::stream stream{tira::gpu()};
    Rng rng(seed);
    for (const Shape& s : shapes) {
        CAPTURE(s.m);
        CAPTURE(s.n);
        CAPTURE(s.k);
        const auto a = rand_int_halves(static_cast<std::size_t>(s.m) * s.k, 3, rng);
        const auto b = rand_int_halves(static_cast<std::size_t>(s.k) * s.n, 3, rng);
        const auto want = host_gemm(s, a, b);
        const auto d_a = tira::to_gpu(stream, a);
        const auto d_b = tira::to_gpu(stream, b);
        auto d_c = tira::to_gpu(stream, std::vector<float>(want.size(), 9999.0f));
        fn(stream, s, span<const half>(d_a), span<const half>(d_b), span<float>(d_c));
        const auto got = tira::to_host(stream, d_c);
        CHECK(diff_exact(got, want, s.n) == "");
    }
}

}  // namespace

TEST_CASE("task1 gemm_mma_sync") {
    // Unit-impulse test checking exact lane fragment mapping for 16x8x16.
    cuda::stream stream{tira::gpu()};
    std::vector<half> a(16 * 16, __float2half(0.0f));
    std::vector<half> b(16 * 8, __float2half(0.0f));
    a[3 * 16 + 11] = __float2half(2.0f);
    b[11 * 8 + 5] = __float2half(3.0f);
    a[13 * 16 + 4] = __float2half(-2.0f);
    b[4 * 8 + 7] = __float2half(5.0f);
    const auto d_a = tira::to_gpu(stream, a), d_b = tira::to_gpu(stream, b);
    auto d_c = tira::gpu_buffer<float>(stream, 16 * 8);
    gemm_mma_sync(stream, {16, 8, 16}, d_a, d_b, d_c);
    const auto got = tira::to_host(stream, d_c);
    CHECK(diff_exact(got, host_gemm({16, 8, 16}, a, b), 8) == "");

    std::vector<Shape> shapes{{16, 8, 16}, {64, 64, 32}, {128, 128, 64}};
    if (!tira::checked) shapes.push_back({256, 256, 128});
    check_gemm_fn(gemm_mma_sync, shapes, 5501);
}

TEST_CASE("task2 gemm_ldmatrix") {
    std::vector<Shape> shapes{{128, 128, 16}, {128, 256, 64}};
    if (!tira::checked) shapes.push_back({256, 256, 128});
    check_gemm_fn(gemm_ldmatrix, shapes, 5502);
}

TEST_CASE("task3 xor_swizzle") {
    // Analytical verification: xor_swizzle_chunk is an exact bijection per row AND yields literally
    // ZERO shared-memory bank conflicts across all 32 banks on both writes and ldmatrix reads!
    for (int row_chunks : {2, 4, 8, 16}) {
        CAPTURE(row_chunks);
        // 1. Row bijection (writes)
        for (int r = 0; r < 16; ++r) {
            std::vector<int> seen(static_cast<std::size_t>(row_chunks), 0);
            for (int c = 0; c < row_chunks; ++c) {
                const int sw = xor_swizzle_chunk(r, c, row_chunks);
                REQUIRE(sw >= 0);
                REQUIRE(sw < row_chunks);
                seen[static_cast<std::size_t>(sw)]++;
            }
            for (int cnt : seen) REQUIRE(cnt == 1);
        }
        // 2. 0 bank conflicts on 8-row ldmatrix reads for every logical column chunk c
        const int row_bytes = row_chunks * 16;
        for (int c = 0; c < row_chunks; ++c) {
            std::array<int, 32> bank_hits{};
            for (int r = 0; r < 8; ++r) {
                const int sw = xor_swizzle_chunk(r, c, row_chunks);
                const int byte_addr = r * row_bytes + sw * 16;
                const int start_bank = (byte_addr / 4) % 32;
                for (int w = 0; w < 4; ++w) bank_hits[static_cast<std::size_t>((start_bank + w) % 32)]++;
            }
            for (int h : bank_hits) REQUIRE(h == 1);  // Every single one of the 32 banks hit once!
        }
    }

    std::vector<Shape> shapes{{128, 128, 32}, {128, 256, 96}};
    if (!tira::checked) shapes.push_back({256, 256, 128});
    check_gemm_fn(gemm_xor_swizzle, shapes, 5503);
}

TEST_CASE("task4 gemm_cp_async") {
    std::vector<Shape> shapes{{128, 128, 32}, {128, 128, 64}, {128, 256, 128}};
    if (!tira::checked) shapes.insert(shapes.end(), {{256, 256, 128}, {512, 384, 160}});
    check_gemm_fn(gemm_cp_async, shapes, 5504);
}

TEST_CASE("task5 gemm_fp8_block_scaled") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5505);
    std::vector<Shape> shapes{{64, 64, 32}, {128, 64, 96}};
    if (!tira::checked) shapes.push_back({256, 256, 128});

    // Valid non-NaN E4M3 codes (small exact-ish values with exponent in [4..10])
    std::vector<std::uint8_t> valid_codes;
    for (int s = 0; s < 2; ++s)
        for (int e = 4; e <= 10; ++e)
            for (int m = 0; m < 8; ++m)
                valid_codes.push_back(static_cast<std::uint8_t>((s << 7) | (e << 3) | m));
    valid_codes.push_back(0);

    for (const Shape& s : shapes) {
        CAPTURE(s.m);
        CAPTURE(s.n);
        CAPTURE(s.k);
        const int nblk = s.k / 32;
        std::vector<std::uint8_t> a_val(static_cast<std::size_t>(s.m) * s.k);
        std::vector<std::uint8_t> b_val(static_cast<std::size_t>(s.n) * s.k);
        for (auto& x : a_val) x = valid_codes[rng() % valid_codes.size()];
        for (auto& x : b_val) x = valid_codes[rng() % valid_codes.size()];

        std::vector<float> sa(static_cast<std::size_t>(s.m) * nblk);
        std::vector<float> sb(static_cast<std::size_t>(s.n) * nblk);
        std::uniform_real_distribution<float> sdist(0.125f, 2.0f);
        for (float& x : sa) x = sdist(rng);
        for (float& x : sb) x = sdist(rng);

        // Host reference
        std::vector<float> want(static_cast<std::size_t>(s.m) * s.n, 0.0f);
        std::vector<float> mag(static_cast<std::size_t>(s.m) * s.n, 0.0f);
#pragma omp parallel for
        for (int i = 0; i < s.m; ++i) {
            for (int j = 0; j < s.n; ++j) {
                double sum = 0.0, total = 0.0;
                for (int blk = 0; blk < nblk; ++blk) {
                    double part = 0.0;
                    for (int t = 0; t < 32; ++t) {
                        part += static_cast<double>(ptx::e4m3_to_float(a_val[i * s.k + blk * 32 + t])) *
                                static_cast<double>(ptx::e4m3_to_float(b_val[j * s.k + blk * 32 + t]));
                    }
                    const double scaled =
                        part * static_cast<double>(sa[i * nblk + blk]) * static_cast<double>(sb[j * nblk + blk]);
                    sum += scaled;
                    total += std::abs(scaled);
                }
                want[static_cast<std::size_t>(i) * s.n + j] = static_cast<float>(sum);
                mag[static_cast<std::size_t>(i) * s.n + j] = static_cast<float>(total);
            }
        }

        const auto d_av = tira::to_gpu(stream, a_val), d_bv = tira::to_gpu(stream, b_val);
        const auto d_sa = tira::to_gpu(stream, sa), d_sb = tira::to_gpu(stream, sb);
        auto d_c = tira::gpu_buffer<float>(stream, want.size());
        gemm_fp8_block_scaled(stream, s, {d_av, d_sa}, {d_bv, d_sb}, d_c);
        const auto got = tira::to_host(stream, d_c);
        for (std::size_t i = 0; i < want.size(); ++i) {
            REQUIRE(std::abs(got[i] - want[i]) <= 1e-4f * (1.0f + mag[i]));
        }
    }
}

TEST_CASE("task6 gemm_marlin_w4a16") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5506);
    // Test skinny LLM decode (M=16) as well as larger M!
    std::vector<Shape> shapes{{16, 64, 128}, {16, 128, 256}, {32, 128, 256}};
    if (!tira::checked) shapes.push_back({64, 256, 512});

    for (const Shape& s : shapes) {
        CAPTURE(s.m);
        CAPTURE(s.n);
        CAPTURE(s.k);
        const auto a = rand_int_halves(static_cast<std::size_t>(s.m) * s.k, 2, rng);
        const int words_k = s.k / 8;
        const int groups_k = s.k / 128;
        std::vector<std::uint32_t> b_q4(static_cast<std::size_t>(s.n) * words_k);
        for (auto& w : b_q4) w = static_cast<std::uint32_t>(rng());
        std::vector<half> scales(static_cast<std::size_t>(s.n) * groups_k);
        for (half& sc : scales) {
            const float f = static_cast<float>(static_cast<int>(rng() % 9) - 4) * 0.25f;
            sc = __float2half(f);
        }

        const auto d_a = tira::to_gpu(stream, a);
        const auto d_bq = tira::to_gpu(stream, b_q4);
        const auto d_sc = tira::to_gpu(stream, scales);
        auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
        auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

        gemm_marlin_w4a16(stream, s, d_a, d_bq, d_sc, d_got);
        baseline::gemm_w4a16_naive(stream, s, d_a, d_bq, d_sc, d_want);

        const auto got = tira::to_host(stream, d_got);
        const auto want = tira::to_host(stream, d_want);
        CHECK(diff_exact(got, want, s.n) == "");
    }
}

TEST_CASE("task7 moe_grouped_gemm") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5507);
    // Test 8 experts with skewed token counts INCLUDING empty experts (0 tokens)!
    const int num_experts = tira::checked ? 8 : 32;
    const int n = 128, k = 64;
    std::vector<int> offsets(static_cast<std::size_t>(num_experts + 1), 0);
    for (int e = 0; e < num_experts; ++e) {
        int me = 0;
        if (e == 0 || e == 3) me = 0;  // intentionally empty experts
        else if (e == 1) me = 48;
        else me = static_cast<int>((rng() % 4) * 16);
        offsets[static_cast<std::size_t>(e + 1)] = offsets[static_cast<std::size_t>(e)] + me;
    }
    const int total_m = offsets.back();
    REQUIRE(total_m > 0);

    const auto a = rand_int_halves(static_cast<std::size_t>(total_m) * k, 3, rng);
    const auto b = rand_int_halves(static_cast<std::size_t>(num_experts) * k * n, 3, rng);

    const auto d_a = tira::to_gpu(stream, a);
    const auto d_b = tira::to_gpu(stream, b);
    const auto d_off = tira::to_gpu(stream, offsets);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(total_m) * n);
    auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(total_m) * n);

    moe_grouped_gemm(stream, num_experts, total_m, n, k, d_a, d_b, d_off, d_got);
    baseline::moe_per_expert_launches(stream, num_experts, total_m, n, k, d_a, d_b, d_off, d_want);

    CHECK(diff_exact(tira::to_host(stream, d_got), tira::to_host(stream, d_want), n) == "");
}

TEST_CASE("task8 gemm_streamk_swiglu") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5508);
    // Skinny shape (1x2 = 2 tiles split across many SMs -> heavily exercises Stream-K split path!)
    // AND larger shape (4x4 = 16 tiles).
    std::vector<Shape> shapes{{64, 128, 256}, {128, 128, 128}};
    if (!tira::checked) shapes.push_back({256, 256, 512});

    for (const Shape& s : shapes) {
        CAPTURE(s.m);
        CAPTURE(s.n);
        CAPTURE(s.k);
        // Scale down slightly so SiLU inputs stay in active [-4, +4] range.
        std::vector<half> a(static_cast<std::size_t>(s.m) * s.k);
        std::vector<half> bg(static_cast<std::size_t>(s.k) * s.n);
        std::vector<half> bu(static_cast<std::size_t>(s.k) * s.n);
        std::uniform_real_distribution<float> dist(-0.25f, 0.25f);
        for (half& x : a) x = __float2half(dist(rng));
        for (half& x : bg) x = __float2half(dist(rng));
        for (half& x : bu) x = __float2half(dist(rng));
        std::vector<float> bias_g(static_cast<std::size_t>(s.n)), bias_u(static_cast<std::size_t>(s.n));
        for (float& x : bias_g) x = dist(rng);
        for (float& x : bias_u) x = dist(rng);

        const auto d_a = tira::to_gpu(stream, a);
        const auto d_bg = tira::to_gpu(stream, bg);
        const auto d_bu = tira::to_gpu(stream, bu);
        const auto d_bias_g = tira::to_gpu(stream, bias_g);
        const auto d_bias_u = tira::to_gpu(stream, bias_u);
        auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
        auto d_want = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

        gemm_streamk_swiglu(stream, s, d_a, d_bg, d_bu, d_bias_g, d_bias_u, d_got);
        baseline::gemm_dp_swiglu_unfused(stream, s, d_a, d_bg, d_bu, d_bias_g, d_bias_u, d_want);

        const auto got = tira::to_host(stream, d_got);
        const auto want = tira::to_host(stream, d_want);
        for (std::size_t i = 0; i < want.size(); ++i) {
            REQUIRE(std::abs(got[i] - want[i]) <= 1e-3f + 1e-3f * std::abs(want[i]));
        }
    }
}
