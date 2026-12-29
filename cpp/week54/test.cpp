// Tests for Week 54: PTX, SASS & LLM Register Alchemy.
#include <doctest/doctest.h>

#include <algorithm>
#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>
#include <numeric>
#include <random>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w54;

namespace {

using Rng = std::mt19937_64;

std::vector<float> random_floats(std::size_t n, float lo, float hi, Rng& rng) {
    std::uniform_real_distribution<float> dist(lo, hi);
    std::vector<float> v(n);
    for (float& x : v) x = dist(rng);
    return v;
}

std::uint32_t ulp_distance(float a, float b) {
    const auto ia = std::bit_cast<std::uint32_t>(a);
    const auto ib = std::bit_cast<std::uint32_t>(b);
    auto ordered = [](std::uint32_t u) -> std::uint32_t {
        return (u & 0x80000000u) ? (~u) : (u ^ 0x80000000u);
    };
    const std::uint32_t oa = ordered(ia), ob = ordered(ib);
    return oa >= ob ? (oa - ob) : (ob - oa);
}

}  // namespace

TEST_CASE("task1 no_spill_transform") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5401);
    const std::vector<int> row_counts = tira::checked ? std::vector<int>{1, 17, 256}
                                                      : std::vector<int>{1, 31, 256, 4096};
    for (int rows : row_counts) {
        CAPTURE(rows);
        const auto in = random_floats(static_cast<std::size_t>(rows) * 32, -3.0f, 3.0f, rng);
        const auto weights = random_floats(32 * 8, -1.0f, 1.0f, rng);
        const auto bias = random_floats(8, -0.5f, 0.5f, rng);

        std::vector<float> want(static_cast<std::size_t>(rows) * 8, 0.0f);
        for (int r = 0; r < rows; ++r) {
            double sum = 0.0;
            for (int j = 0; j < 32; ++j) sum += in[static_cast<std::size_t>(r) * 32 + j];
            const double mean = sum / 32.0;
            double var = 0.0;
            for (int j = 0; j < 32; ++j) {
                const double d = in[static_cast<std::size_t>(r) * 32 + j] - mean;
                var += d * d;
            }
            const double inv_std = 1.0 / std::sqrt(var / 32.0 + 1e-5);
            for (int c = 0; c < 8; ++c) {
                double acc = bias[c];
                for (int j = 0; j < 32; ++j) {
                    const double x = (in[static_cast<std::size_t>(r) * 32 + j] - mean) * inv_std;
                    acc += x * weights[static_cast<std::size_t>(j) * 8 + c];
                }
                want[static_cast<std::size_t>(r) * 8 + c] = static_cast<float>(acc);
            }
        }

        const auto d_in = tira::to_gpu(stream, in);
        const auto d_w = tira::to_gpu(stream, weights);
        const auto d_b = tira::to_gpu(stream, bias);
        auto d_out = tira::gpu_buffer<float>(stream, want.size());
        auto d_base = tira::gpu_buffer<float>(stream, want.size());

        no_spill_transform(stream, rows, d_in, d_w, d_b, d_out);
        baseline::spill_prone_transform(stream, rows, d_in, d_w, d_b, d_base);

        const auto got = tira::to_host(stream, d_out);
        const auto base = tira::to_host(stream, d_base);
        for (std::size_t i = 0; i < want.size(); ++i) {
            REQUIRE(std::abs(got[i] - want[i]) <= 1e-4f + 1e-4f * std::abs(want[i]));
            REQUIRE(std::abs(base[i] - want[i]) <= 1e-4f + 1e-4f * std::abs(want[i]));
        }
    }
}

TEST_CASE("task2 gather_stream_ptx") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5402);
    const std::size_t table_n = tira::checked ? 4096 : 14336;  // 56 KB hot L1 LUT
    const std::size_t n = tira::checked ? 2048 : 32768;
    const int step = (table_n > 1021) ? 1021 : 1;
    const auto table = random_floats(table_n, -2.0f, 2.0f, rng);
    const auto d_table = tira::to_gpu(stream, table);

    for (int channels : {1, 4}) {
        CAPTURE(channels);
        const auto scale = random_floats(n * static_cast<std::size_t>(channels), -0.5f, 0.5f, rng);
        const auto residual = random_floats(n * static_cast<std::size_t>(channels), -2.0f, 2.0f, rng);
        std::vector<int> indices(n);
        for (int& idx : indices) idx = static_cast<int>(rng() % table_n);

        const auto d_idx = tira::to_gpu(stream, indices);
        const auto d_scale = tira::to_gpu(stream, scale);
        const auto d_res = tira::to_gpu(stream, residual);
        auto d_out = tira::gpu_buffer<float>(stream, n);
        auto d_base = tira::gpu_buffer<float>(stream, n);

        gather_stream_ptx(stream, d_table, d_idx, d_scale, d_res, d_out);
        baseline::gather_stream(stream, d_table, d_idx, d_scale, d_res, d_base);
        const auto got = tira::to_host(stream, d_out);
        const auto base = tira::to_host(stream, d_base);
        for (std::size_t i = 0; i < n; ++i) {
            double s = 0.0, r = 0.0;
            for (int c = 0; c < channels; ++c) {
                const std::size_t off = static_cast<std::size_t>(c) * n + i;
                s += scale[off];
                r += residual[off];
            }
            double acc = r;
            std::size_t slot = static_cast<std::size_t>(indices[i]);
            for (int t = 0; t < 16; ++t) {
                acc += static_cast<double>(table[slot]) * s;
                slot = (slot + static_cast<std::size_t>(step)) % table_n;
            }
            const float want = static_cast<float>(acc);
            REQUIRE(std::abs(got[i] - want) <= 1e-4f * (1.0f + std::abs(want)));
            REQUIRE(std::abs(base[i] - want) <= 1e-4f * (1.0f + std::abs(want)));
        }
    }
}

TEST_CASE("task3 marlin_dequant_int4") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5403);
    const int group_size = 128;
    const std::size_t num_words = tira::checked ? 512 : 16384;
    const std::size_t n = num_words * 8;

    std::vector<std::uint32_t> packed(num_words);
    // Cover all 16 nibble values exhaustively in the first 2 words.
    packed[0] = 0x76543210u;
    packed[1] = 0xFEDCBA98u;
    for (std::size_t i = 2; i < num_words; ++i) packed[i] = static_cast<std::uint32_t>(rng());

    std::vector<half> scales(n / group_size);
    for (half& s : scales) {
        const float f = static_cast<float>(static_cast<int>(rng() % 200) - 100) / 64.0f;
        s = __float2half(f);
    }

    const auto d_packed = tira::to_gpu(stream, packed);
    const auto d_scales = tira::to_gpu(stream, scales);
    auto d_out = tira::gpu_buffer<half>(stream, n);
    auto d_base = tira::gpu_buffer<half>(stream, n);

    marlin_dequant_int4(stream, d_packed, d_scales, d_out, group_size);
    baseline::dequant_int4(stream, d_packed, d_scales, d_base, group_size);

    const auto got = tira::to_host(stream, d_out);
    const auto base = tira::to_host(stream, d_base);

    // Must be bit-exact against scalar baseline for every single nibble and scale!
    for (std::size_t i = 0; i < n; ++i) {
        const auto bg = std::bit_cast<std::uint16_t>(got[i]);
        const auto bb = std::bit_cast<std::uint16_t>(base[i]);
        // Normalize -0.0h vs +0.0h (only differs when scale == -0.0h or q == 8 with negative scale)
        const bool both_zero = ((bg & 0x7FFFu) == 0) && ((bb & 0x7FFFu) == 0);
        if (!both_zero) {
            CAPTURE(i);
            CAPTURE(__half2float(got[i]));
            CAPTURE(__half2float(base[i]));
            REQUIRE(bg == bb);
        }
    }
}

TEST_CASE("task4 exp2_poly_fma") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5404);
    const std::size_t n = tira::checked ? 4096 : 65536;
    std::vector<float> in(n);
    // Test boundary points, integers, half-integers, and random values across [-125, 125].
    in[0] = 0.0f;
    in[1] = 1.0f;
    in[2] = -1.0f;
    in[3] = 0.5f;
    in[4] = -0.5f;
    in[5] = -126.0f;
    in[6] = -140.0f;
    in[7] = 126.0f;
    std::uniform_real_distribution<float> dist(-125.0f, 125.0f);
    for (std::size_t i = 8; i < n; ++i) in[i] = dist(rng);

    const auto d_in = tira::to_gpu(stream, in);
    auto d_poly = tira::gpu_buffer<float>(stream, n);
    auto d_sfu = tira::gpu_buffer<float>(stream, n);
    exp2_poly_fma(stream, d_in, d_poly);
    baseline::exp2_sfu(stream, d_in, d_sfu);

    const auto poly = tira::to_host(stream, d_poly);
    const auto sfu = tira::to_host(stream, d_sfu);

    double max_rel = 0.0;
    std::uint32_t max_ulp_sfu = 0;
    std::uint32_t max_ulp_poly = 0;
    for (std::size_t i = 0; i < n; ++i) {
        if (in[i] < -126.0f) {
            REQUIRE(poly[i] == 0.0f);
            continue;
        }
        const float exact = std::exp2(in[i]);
        const double rel = std::abs(static_cast<double>(poly[i]) - static_cast<double>(exact)) /
                           static_cast<double>(exact);
        max_rel = std::max(max_rel, rel);
        max_ulp_poly = std::max(max_ulp_poly, ulp_distance(poly[i], exact));
        max_ulp_sfu = std::max(max_ulp_sfu, ulp_distance(sfu[i], exact));
    }
    CAPTURE(max_rel);
    CAPTURE(max_ulp_poly);
    CAPTURE(max_ulp_sfu);
    // Degree-3 minimax on [-0.5, 0.5] guarantees max relative error < 8e-5 (~0.08 FP16 ULP, <= 1300 FP32 ULPs).
    CHECK(max_rel < 8.5e-5);
    CHECK(max_ulp_poly <= 1350u);
    CHECK(max_ulp_sfu <= 4u);

    // Also verify dual-pipe kernel matches SFU-iter kernel closely.
    auto d_dual = tira::gpu_buffer<float>(stream, 1024);
    auto d_sfu_it = tira::gpu_buffer<float>(stream, 1024);
    const std::vector<float> softmax_in = random_floats(1024, -12.0f, 0.0f, rng);
    const auto d_sm = tira::to_gpu(stream, softmax_in);
    exp2_dual_pipe(stream, d_sm, d_dual, 8);
    baseline::exp2_sfu_iter(stream, d_sm, d_sfu_it, 8);
    const auto dual = tira::to_host(stream, d_dual);
    const auto sfu_it = tira::to_host(stream, d_sfu_it);
    for (std::size_t i = 0; i < 1024; ++i) {
        REQUIRE(std::abs(dual[i] - sfu_it[i]) <= 1e-4f * (1.0f + std::abs(sfu_it[i])));
    }
}

TEST_CASE("task5 vec128_axpby") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5405);
    const std::size_t n = tira::checked ? 4096 : 131072;
    const auto a = random_floats(n, -5.0f, 5.0f, rng);
    const auto b = random_floats(n, -5.0f, 5.0f, rng);
    const float alpha = 1.75f, beta = -0.625f;

    const auto d_a = tira::to_gpu(stream, a);
    const auto d_b = tira::to_gpu(stream, b);
    auto d_out = tira::gpu_buffer<float>(stream, n);

    vec128_axpby(stream, alpha, d_a, beta, d_b, d_out);
    const auto got = tira::to_host(stream, d_out);
    for (std::size_t i = 0; i < n; ++i) {
        const float want = std::fma(alpha, a[i], beta * b[i]);
        REQUIRE(std::abs(got[i] - want) <= 1e-5f * (1.0f + std::abs(want)));
    }
}

TEST_CASE("task6 redux_and_match") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5406);

    // Part A: per-warp sum and max via redux.sync (sm_80+) / butterfly (sm_75).
    const std::size_t warps = tira::checked ? 32 : 1024;
    const std::size_t n = warps * 32;
    std::vector<int> in(n);
    for (int& x : in) x = static_cast<int>(rng() % 2001) - 1000;

    const auto d_in = tira::to_gpu(stream, in);
    auto d_sum = tira::gpu_buffer<int>(stream, warps);
    auto d_max = tira::gpu_buffer<int>(stream, warps);
    warp_reduce_sum_max(stream, d_in, d_sum, d_max);
    const auto got_sum = tira::to_host(stream, d_sum);
    const auto got_max = tira::to_host(stream, d_max);
    for (std::size_t w = 0; w < warps; ++w) {
        int want_sum = 0, want_max = std::numeric_limits<int>::min();
        for (std::size_t l = 0; l < 32; ++l) {
            const int v = in[w * 32 + l];
            want_sum += v;
            want_max = std::max(want_max, v);
        }
        REQUIRE(got_sum[w] == want_sum);
        REQUIRE(got_max[w] == want_max);
    }

    // Part B: match.any.sync warp-coalesced aggregation (including non-multiple-of-32 tail).
    const std::size_t m = tira::checked ? 1003 : 65521;
    const int num_bins = 64;
    std::vector<int> keys(m), vals(m), want_bins(num_bins, 0);
    for (std::size_t i = 0; i < m; ++i) {
        // Heavy hot-key skew (half land in bins 0..3) to stress match.any peer groups.
        keys[i] = (rng() % 2 == 0) ? static_cast<int>(rng() % 4) : static_cast<int>(rng() % num_bins);
        vals[i] = static_cast<int>(rng() % 11) - 5;
        want_bins[static_cast<std::size_t>(keys[i])] += vals[i];
    }
    const auto d_keys = tira::to_gpu(stream, keys);
    const auto d_vals = tira::to_gpu(stream, vals);
    auto d_bins = tira::to_gpu(stream, std::vector<int>(num_bins, 0));
    warp_match_aggregate(stream, d_keys, d_vals, d_bins);
    const auto got_bins = tira::to_host(stream, d_bins);
    CHECK(got_bins == want_bins);
}

TEST_CASE("task7 uniform_batched_dot") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5407);
    const int rows = tira::checked ? 64 : 1024;
    const int k = tira::checked ? 256 : 2048;
    const auto mat = random_floats(static_cast<std::size_t>(rows) * static_cast<std::size_t>(k), -1.0f, 1.0f, rng);
    const auto weights = random_floats(static_cast<std::size_t>(k), -1.0f, 1.0f, rng);
    const auto bias = random_floats(static_cast<std::size_t>(rows), -2.0f, 2.0f, rng);

    const auto d_mat = tira::to_gpu(stream, mat);
    const auto d_w = tira::to_gpu(stream, weights);
    const auto d_b = tira::to_gpu(stream, bias);
    auto d_out = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(rows));

    uniform_batched_dot(stream, rows, k, d_mat, d_w, d_b, d_out);
    const auto got = tira::to_host(stream, d_out);
    for (int r = 0; r < rows; ++r) {
        double want = bias[static_cast<std::size_t>(r)];
        for (int c = 0; c < k; ++c) {
            want += static_cast<double>(mat[static_cast<std::size_t>(r) * k + c]) *
                    static_cast<double>(weights[static_cast<std::size_t>(c)]);
        }
        REQUIRE(std::abs(got[static_cast<std::size_t>(r)] - static_cast<float>(want)) <=
                1e-3f + 1e-4f * std::abs(static_cast<float>(want)));
    }
}

TEST_CASE("task8 gpu_queue_roundtrip") {
    cuda::stream stream{tira::gpu()};
    const int num_producers = 4;  // 4 producer warps + 4 consumer warps = 8 resident blocks
    const int items_per_thread = tira::checked ? 4 : 32;
    const int ring_cap = 64;  // intentionally smaller than total items to exercise ring wrap-around!
    const std::size_t total = static_cast<std::size_t>(num_producers) * 32 * static_cast<std::size_t>(items_per_thread);

    auto d_consumed = tira::to_gpu(stream, std::vector<std::uint32_t>(total, 0xFFFFFFFFu));
    gpu_queue_roundtrip(stream, num_producers, items_per_thread, ring_cap, d_consumed);
    auto got = tira::to_host(stream, d_consumed);
    std::ranges::sort(got);

    std::vector<std::uint32_t> want(total);
    std::iota(want.begin(), want.end(), 0u);
    CHECK(got == want);
}
