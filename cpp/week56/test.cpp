// Tests for Week 56: Blackwell B200/B300 PTX & runnable RTX 2000/3000/4000 models.
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <random>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w56;

namespace {

using Rng = std::mt19937_64;

std::vector<float> random_normal(std::size_t n, float stddev, Rng& rng) {
    std::normal_distribution<float> dist(0.0f, stddev);
    std::vector<float> v(n);
    for (float& x : v) x = dist(rng);
    return v;
}

std::vector<half> random_half_ints(std::size_t n, int bound, Rng& rng) {
    std::uniform_int_distribution<int> dist(-bound, bound);
    std::vector<half> v(n);
    for (half& x : v) x = __float2half(static_cast<float>(dist(rng)));
    return v;
}

float poly_ref(float x) {
    float y = x;
    for (int iter = 0; iter < 24; ++iter) {
        y = std::fmaf(std::fmaf(std::fmaf(0.125f, y, -0.25f), y, 0.5f), y, 0.25f);
    }
    return y;
}

}  // namespace

TEST_CASE("task1 mbarrier_ring") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5601);
    const std::vector<std::size_t> sizes = tira::checked ? std::vector<std::size_t>{1024, 4096}
                                                         : std::vector<std::size_t>{1024, 8192, 65536};
    for (std::size_t n : sizes) {
        auto h_in = random_normal(n, 0.5f, rng);
        auto d_in = tira::to_gpu(stream, h_in);
        auto d_out = tira::gpu_buffer<float>(stream, n);
        for (int stages : {2, 3, 4}) {
            ring_transform(stream, d_in, d_out, stages);
            auto h_out = tira::to_host(stream, d_out);
            float max_err = 0.0f;
            for (std::size_t i = 0; i < n; ++i) {
                max_err = std::max(max_err, std::fabs(h_out[i] - poly_ref(h_in[i])));
            }
            CHECK(max_err < 1e-5f);
        }
    }
}

TEST_CASE("task2 warp_spec_gemm") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5602);
    const std::vector<Shape> shapes = tira::checked ? std::vector<Shape>{{64, 64, 32}, {128, 64, 64}}
                                                    : std::vector<Shape>{{64, 64, 32}, {128, 192, 64}, {256, 256, 128}};
    for (Shape s : shapes) {
        const auto h_a = random_half_ints(static_cast<std::size_t>(s.m) * s.k, 3, rng);
        const auto h_b = random_half_ints(static_cast<std::size_t>(s.k) * s.n, 3, rng);
        const auto d_a = tira::to_gpu(stream, h_a);
        const auto d_b = tira::to_gpu(stream, h_b);
        auto d_c = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
        warp_spec_gemm(stream, s, d_a, d_b, d_c);
        const auto h_c = tira::to_host(stream, d_c);

        std::size_t mismatches = 0;
        for (int i = 0; i < s.m; ++i) {
            for (int j = 0; j < s.n; ++j) {
                float ref = 0.0f;
                for (int k = 0; k < s.k; ++k) {
                    ref += __half2float(h_a[i * s.k + k]) * __half2float(h_b[k * s.n + j]);
                }
                if (h_c[i * s.n + j] != ref) ++mismatches;
            }
        }
        CHECK(mismatches == 0);
    }
}

TEST_CASE("task3 nvfp4_and_mxfp4") {
    // 1. Verify exact E2M1 and scale encode/decode round-trip.
    const float expected_e2m1[8] = {0.0f, 0.5f, 1.0f, 1.5f, 2.0f, 3.0f, 4.0f, 6.0f};
    for (std::uint8_t c = 0; c < 8; ++c) {
        CHECK(decode_e2m1(c) == doctest::Approx(expected_e2m1[c]));
        CHECK(decode_e2m1(c | 8u) == doctest::Approx(-expected_e2m1[c]));
        CHECK(encode_e2m1(expected_e2m1[c]) == c);
        if (c > 0) CHECK(encode_e2m1(-expected_e2m1[c]) == static_cast<std::uint8_t>(c | 8u));
    }
    CHECK(decode_ue4m3(encode_ue4m3(1.5f)) == doctest::Approx(1.5f));
    CHECK(decode_ue4m3(encode_ue4m3(448.0f)) == doctest::Approx(448.0f));
    CHECK(decode_ue8m0(encode_ue8m0(0.75f)) == doctest::Approx(1.0f));
    CHECK(decode_ue8m0(encode_ue8m0(0.5f)) == doctest::Approx(0.5f));

    // 2. Online quantize + block-scaled matmul vs exact host dequantized reference and FP32 truth.
    cuda::stream stream{tira::gpu()};
    Rng rng(5603);
    const Shape s = tira::checked ? Shape{32, 32, 64} : Shape{64, 64, 128};
    const auto h_a = random_normal(static_cast<std::size_t>(s.m) * s.k, 0.8f, rng);
    const auto h_bt = random_normal(static_cast<std::size_t>(s.n) * s.k, 0.8f, rng);
    const auto d_a = tira::to_gpu(stream, h_a);
    const auto d_bt = tira::to_gpu(stream, h_bt);

    // NVFP4 (block size 16, ue4m3 + tensor_scale)
    const float ts = 0.25f;
    auto d_ap = tira::gpu_buffer<std::uint8_t>(stream, h_a.size() / 2);
    auto d_as = tira::gpu_buffer<std::uint8_t>(stream, h_a.size() / 16);
    auto d_bp = tira::gpu_buffer<std::uint8_t>(stream, h_bt.size() / 2);
    auto d_bs = tira::gpu_buffer<std::uint8_t>(stream, h_bt.size() / 16);
    quantize_nvfp4(stream, d_a, ts, d_ap, d_as);
    quantize_nvfp4(stream, d_bt, ts, d_bp, d_bs);

    auto d_c = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    auto d_ref = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    Nvfp4Matrix ma{d_ap, d_as, ts};
    Nvfp4Matrix mb{d_bp, d_bs, ts};
    matmul_nvfp4(stream, s, ma, mb, d_c);
    baseline::matmul_nvfp4(stream, s, ma, mb, d_ref);
    const auto h_c = tira::to_host(stream, d_c);
    const auto h_ref = tira::to_host(stream, d_ref);

    float max_diff = 0.0f;
    double sq_err = 0.0, sq_norm = 0.0;
    for (int i = 0; i < s.m; ++i) {
        for (int j = 0; j < s.n; ++j) {
            max_diff = std::max(max_diff, std::fabs(h_c[i * s.n + j] - h_ref[i * s.n + j]));
            float fp32_ref = 0.0f;
            for (int k = 0; k < s.k; ++k) fp32_ref += h_a[i * s.k + k] * h_bt[j * s.k + k];
            const double diff = static_cast<double>(h_c[i * s.n + j] - fp32_ref);
            sq_err += diff * diff;
            sq_norm += static_cast<double>(fp32_ref) * fp32_ref;
        }
    }
    CHECK(max_diff < 1e-4f);
    const double nvfp4_rel_err = std::sqrt(sq_err / sq_norm);
    CHECK(nvfp4_rel_err < 0.16);  // Fine-grained 16-elem ue4m3 NVFP4 achieves ~10-12% rel L2 error on Gaussian weights

    // MXFP4 (block size 32, ue8m0)
    auto d_map = tira::gpu_buffer<std::uint8_t>(stream, h_a.size() / 2);
    auto d_mas = tira::gpu_buffer<std::uint8_t>(stream, h_a.size() / 32);
    auto d_mbp = tira::gpu_buffer<std::uint8_t>(stream, h_bt.size() / 2);
    auto d_mbs = tira::gpu_buffer<std::uint8_t>(stream, h_bt.size() / 32);
    quantize_mxfp4(stream, d_a, d_map, d_mas);
    quantize_mxfp4(stream, d_bt, d_mbp, d_mbs);
    auto d_mc = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    matmul_mxfp4(stream, s, {d_map, d_mas}, {d_mbp, d_mbs}, d_mc);
    const auto h_mc = tira::to_host(stream, d_mc);
    const auto h_map = tira::to_host(stream, d_map);
    const auto h_mas = tira::to_host(stream, d_mas);
    const auto h_mbp = tira::to_host(stream, d_mbp);
    const auto h_mbs = tira::to_host(stream, d_mbs);

    float mx_max_diff = 0.0f;
    for (int i = 0; i < s.m; ++i) {
        for (int j = 0; j < s.n; ++j) {
            float ref = 0.0f;
            for (int blk = 0; blk < s.k / 32; ++blk) {
                float p = 0.0f;
                for (int bi = 0; bi < 16; ++bi) {
                    const std::uint8_t pa = h_map[i * (s.k / 2) + blk * 16 + bi];
                    const std::uint8_t pb = h_mbp[j * (s.k / 2) + blk * 16 + bi];
                    p += decode_e2m1(pa & 0xFu) * decode_e2m1(pb & 0xFu);
                    p += decode_e2m1(pa >> 4) * decode_e2m1(pb >> 4);
                }
                ref += p * decode_ue8m0(h_mas[i * (s.k / 32) + blk]) * decode_ue8m0(h_mbs[j * (s.k / 32) + blk]);
            }
            mx_max_diff = std::max(mx_max_diff, std::fabs(h_mc[i * s.n + j] - ref));
        }
    }
    CHECK(mx_max_diff < 1e-4f);
}

TEST_CASE("task4 deepgemm_block_scaled") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5604);
    const Shape s = tira::checked ? Shape{64, 64, 128} : Shape{128, 128, 256};
    std::uniform_int_distribution<int> idist(-64, 64);
    std::uniform_real_distribution<float> sdist(0.05f, 1.5f);

    std::vector<std::int8_t> h_a(static_cast<std::size_t>(s.m) * s.k);
    std::vector<std::int8_t> h_bt(static_cast<std::size_t>(s.n) * s.k);
    for (auto& x : h_a) x = static_cast<std::int8_t>(idist(rng));
    for (auto& x : h_bt) x = static_cast<std::int8_t>(idist(rng));

    const int kb = s.k / 64;
    std::vector<float> h_sa(static_cast<std::size_t>(s.m) * kb);
    std::vector<float> h_sb(static_cast<std::size_t>(s.n / 64) * kb);
    for (float& x : h_sa) x = sdist(rng);
    for (float& x : h_sb) x = sdist(rng);

    const auto d_a = tira::to_gpu(stream, h_a);
    const auto d_bt = tira::to_gpu(stream, h_bt);
    const auto d_sa = tira::to_gpu(stream, h_sa);
    const auto d_sb = tira::to_gpu(stream, h_sb);
    auto d_c = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    auto d_ref = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

    deepgemm_block_scaled(stream, s, {d_a, d_sa}, {d_bt, d_sb}, d_c);
    baseline::deepgemm_block_scaled(stream, s, {d_a, d_sa}, {d_bt, d_sb}, d_ref);
    const auto h_c = tira::to_host(stream, d_c);
    const auto h_ref = tira::to_host(stream, d_ref);

    float max_rel = 0.0f;
    for (std::size_t i = 0; i < h_c.size(); ++i) {
        const float denom = std::max(1.0f, std::fabs(h_ref[i]));
        max_rel = std::max(max_rel, std::fabs(h_c[i] - h_ref[i]) / denom);
    }
    CHECK(max_rel < 1e-5f);
}

TEST_CASE("task5 tma_2d_model") {
    cuda::stream stream{tira::gpu()};
    const Tma2dDesc desc{40, 50, 32, 32, true};
    std::vector<float> h_src(static_cast<std::size_t>(desc.global_rows) * desc.global_cols);
    for (std::size_t i = 0; i < h_src.size(); ++i) h_src[i] = static_cast<float>(i + 1);

    const auto d_src = tira::to_gpu(stream, h_src);
    auto d_tile = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(desc.tile_rows) * desc.tile_cols);

    // Tile starts at (24, 32) so rows 16..31 and cols 18..31 exceed bounds and must zero-fill.
    tma_2d_model_copy(stream, desc, 24, 32, d_src, d_tile);
    const auto h_tile = tira::to_host(stream, d_tile);

    for (int lr = 0; lr < desc.tile_rows; ++lr) {
        for (int lc = 0; lc < desc.tile_cols; ++lc) {
            const int gr = 24 + lr;
            const int gc = 32 + lc;
            const float want = (gr < desc.global_rows && gc < desc.global_cols) ? h_src[gr * desc.global_cols + gc] : 0.0f;
            const int swz_col = (((lc >> 2) ^ (lr & 7)) << 2) | (lc & 3);
            CHECK(h_tile[lr * desc.tile_cols + swz_col] == want);
        }
    }
}

TEST_CASE("task6 tmem_desc_and_model") {
    // Verify UMMA SmemDescriptor & TMEM address packing bits.
    const std::uint64_t desc = encode_umma_smem_desc(0x2000u, 128u, 1024u, 2u);
    CHECK((desc & 0x3FFFu) == (0x2000u >> 4));
    CHECK(((desc >> 16) & 0x3FFFu) == (128u >> 4));
    CHECK(((desc >> 32) & 0x3FFFu) == (1024u >> 4));
    CHECK(((desc >> 46) & 0x3u) == 1u);
    CHECK(((desc >> 61) & 0x7u) == 2u);
    CHECK(encode_tmem_addr(32, 64) == ((32u << 16) | 64u));

    cuda::stream stream{tira::gpu()};
    Rng rng(5606);
    const Shape s{64, 64, 32};
    const auto h_a = random_half_ints(static_cast<std::size_t>(s.m) * s.k, 2, rng);
    const auto h_b = random_half_ints(static_cast<std::size_t>(s.k) * s.n, 2, rng);
    const auto d_a = tira::to_gpu(stream, h_a);
    const auto d_b = tira::to_gpu(stream, h_b);
    auto d_c = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    tmem_gemm_model(stream, s, d_a, d_b, d_c);
    const auto h_c = tira::to_host(stream, d_c);
    for (int i = 0; i < s.m; ++i) {
        for (int j = 0; j < s.n; ++j) {
            float ref = 0.0f;
            for (int k = 0; k < s.k; ++k) ref += __half2float(h_a[i * s.k + k]) * __half2float(h_b[k * s.n + j]);
            CHECK(h_c[i * s.n + j] == ref);
        }
    }
}

TEST_CASE("task7 nvfp4_cta2_model") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5607);
    const Shape s = tira::checked ? Shape{32, 32, 64} : Shape{64, 64, 128};
    const auto h_a = random_normal(static_cast<std::size_t>(s.m) * s.k, 0.7f, rng);
    const auto h_bt = random_normal(static_cast<std::size_t>(s.n) * s.k, 0.7f, rng);
    const auto d_a = tira::to_gpu(stream, h_a);
    const auto d_bt = tira::to_gpu(stream, h_bt);
    const float ts = 0.5f;

    auto d_ap = tira::gpu_buffer<std::uint8_t>(stream, h_a.size() / 2);
    auto d_as = tira::gpu_buffer<std::uint8_t>(stream, h_a.size() / 16);
    auto d_bp = tira::gpu_buffer<std::uint8_t>(stream, h_bt.size() / 2);
    auto d_bs = tira::gpu_buffer<std::uint8_t>(stream, h_bt.size() / 16);
    quantize_nvfp4(stream, d_a, ts, d_ap, d_as);
    quantize_nvfp4(stream, d_bt, ts, d_bp, d_bs);

    auto d_cta1 = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    auto d_cta2 = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);
    matmul_nvfp4(stream, s, {d_ap, d_as, ts}, {d_bp, d_bs, ts}, d_cta1);
    nvfp4_cta2_model(stream, s, {d_ap, d_as, ts}, {d_bp, d_bs, ts}, d_cta2);
    const auto h1 = tira::to_host(stream, d_cta1);
    const auto h2 = tira::to_host(stream, d_cta2);

    float max_diff = 0.0f;
    for (std::size_t i = 0; i < h1.size(); ++i) {
        max_diff = std::max(max_diff, std::fabs(h1[i] - h2[i]));
    }
    CHECK(max_diff < 1e-4f);
}

TEST_CASE("task8 pdl_rmsnorm_gemm_model") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5608);
    const Shape s = tira::checked ? Shape{32, 32, 64} : Shape{64, 64, 128};
    const float eps = 1e-5f;
    const auto h_x = random_normal(static_cast<std::size_t>(s.m) * s.k, 1.0f, rng);
    const auto h_gamma = random_normal(static_cast<std::size_t>(s.k), 0.5f, rng);
    const auto h_wt = random_normal(static_cast<std::size_t>(s.n) * s.k, 0.5f, rng);

    const auto d_x = tira::to_gpu(stream, h_x);
    const auto d_gamma = tira::to_gpu(stream, h_gamma);
    const auto d_wt = tira::to_gpu(stream, h_wt);
    auto d_scratch = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.k);
    auto d_out = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(s.m) * s.n);

    pdl_rmsnorm_gemm_model(stream, s, d_x, d_gamma, d_wt, eps, d_scratch, d_out);
    const auto h_out = tira::to_host(stream, d_out);

    std::vector<float> norm_ref(static_cast<std::size_t>(s.m) * s.k);
    for (int i = 0; i < s.m; ++i) {
        double sq = 0.0;
        for (int k = 0; k < s.k; ++k) sq += static_cast<double>(h_x[i * s.k + k]) * h_x[i * s.k + k];
        const float inv = 1.0f / std::sqrt(static_cast<float>(sq / s.k) + eps);
        for (int k = 0; k < s.k; ++k) norm_ref[i * s.k + k] = h_x[i * s.k + k] * inv * h_gamma[k];
    }

    float max_err = 0.0f;
    for (int i = 0; i < s.m; ++i) {
        for (int j = 0; j < s.n; ++j) {
            float ref = 0.0f;
            for (int k = 0; k < s.k; ++k) ref += norm_ref[i * s.k + k] * h_wt[j * s.k + k];
            max_err = std::max(max_err, std::fabs(h_out[i * s.n + j] - ref));
        }
    }
    CHECK(max_err < 1e-3f);
}
