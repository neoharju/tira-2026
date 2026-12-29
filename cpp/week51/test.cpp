// Tests for Week 51 (CPU Matrix Engines: BLIS, VNNI, T-MAC LUT & Fused Epilogue).
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <random>
#include <vector>

#include "tasks.hpp"
#include "test_helpers.hpp"

using namespace w51;
using tira::test::Guarded;

namespace {
bool close_rel(double a, double b, double rtol = 1e-4, double atol = 1e-4) {
    return std::fabs(a - b) <= atol + rtol * std::max(std::fabs(a), std::fabs(b));
}
}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: SIMD micro-panel packers pack_a_mr6 and pack_b_nr16") {
    std::mt19937 rng(5101);
    std::uniform_real_distribution<float> dist(-5.0f, 5.0f);

    for (auto [mc, kc, nc] : std::vector<std::tuple<std::size_t, std::size_t, std::size_t>>{
             {1, 1, 1}, {5, 7, 15}, {6, 8, 16}, {12, 19, 32}, {17, 33, 47}, {96, 64, 80}}) {
        CAPTURE(mc);
        CAPTURE(kc);
        CAPTURE(nc);
        const std::size_t lda = kc + 5;
        const std::size_t ldb = nc + 7;
        std::vector<float> A(mc * lda), B(kc * ldb);
        for (float& v : A) v = dist(rng);
        for (float& v : B) v = dist(rng);

        const std::size_t ap_len = ((mc + 5) / 6) * 6 * kc;
        const std::size_t bp_len = ((nc + 15) / 16) * kc * 16;
        Guarded<float> got_a(ap_len, -1.0f), got_b(bp_len, -1.0f);
        std::vector<float> want_a(ap_len, -1.0f), want_b(bp_len, -1.0f);

        baseline::pack_a_mr6(A.data(), lda, want_a.data(), mc, kc);
        pack_a_mr6(A.data(), lda, got_a.data(), mc, kc);
        CHECK(std::ranges::equal(got_a, want_a));

        baseline::pack_b_nr16(B.data(), ldb, want_b.data(), kc, nc);
        pack_b_nr16(B.data(), ldb, got_b.data(), kc, nc);
        CHECK(std::ranges::equal(got_b, want_b));
    }
}

// ---------------------------------------------------------------- Task 2

TEST_CASE("task2: hand-written zero-spill AVX2 6x16 BLIS .S microkernel") {
    std::mt19937 rng(5102);
    std::uniform_real_distribution<float> dist(-2.0f, 2.0f);

    for (std::size_t kc : {std::size_t{0}, std::size_t{1}, std::size_t{3}, std::size_t{4},
                           std::size_t{5}, std::size_t{15}, std::size_t{64}, std::size_t{257}}) {
        for (bool acc : {false, true}) {
            CAPTURE(kc);
            CAPTURE(acc);
            const std::size_t ldc = 23;  // non-multiple stride
            Guarded<float> Ap(kc * 6), Bp(kc * 16);
            std::vector<float> C_want(6 * ldc, 0.0f), C_got(6 * ldc, 0.0f);
            for (float& v : Ap) v = dist(rng);
            for (float& v : Bp) v = dist(rng);
            for (float& v : C_want) v = dist(rng);
            C_got = C_want;

            baseline::ukernel_6x16(kc, Ap.data(), Bp.data(), C_want.data(), ldc, acc);
            ukernel_avx2_6x16(kc, Ap.data(), Bp.data(), C_got.data(), ldc, acc);

            for (std::size_t i = 0; i < 6; ++i) {
                for (std::size_t j = 0; j < 16; ++j) {
                    CHECK(close_rel(C_got[i * ldc + j], C_want[i * ldc + j], 1e-4, 1e-4));
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Task 3

TEST_CASE("task3: hand-written AVX-512 14x32 BLIS .S microkernel (runtime-guarded)") {
    CHECK(has_avx512_14x32_symbol());
    std::mt19937 rng(5103);
    std::uniform_real_distribution<float> dist(-2.0f, 2.0f);

    for (std::size_t kc : {std::size_t{0}, std::size_t{1}, std::size_t{5}, std::size_t{32},
                           std::size_t{129}}) {
        for (bool acc : {false, true}) {
            CAPTURE(kc);
            CAPTURE(acc);
            const std::size_t ldc = 37;
            Guarded<float> Ap(kc * 14), Bp(kc * 32);
            std::vector<float> C_want(14 * ldc), C_got(14 * ldc);
            for (float& v : Ap) v = dist(rng);
            for (float& v : Bp) v = dist(rng);
            for (float& v : C_want) v = dist(rng);
            C_got = C_want;

            baseline::ukernel_14x32(kc, Ap.data(), Bp.data(), C_want.data(), ldc, acc);
            ukernel_avx512_14x32(kc, Ap.data(), Bp.data(), C_got.data(), ldc, acc);

            for (std::size_t i = 0; i < 14; ++i) {
                for (std::size_t j = 0; j < 32; ++j) {
                    CHECK(close_rel(C_got[i * ldc + j], C_want[i * ldc + j], 1e-4, 1e-4));
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Task 4

TEST_CASE("task4: prefetch-choreographed AVX2 6x16 .S microkernel") {
    std::mt19937 rng(5104);
    std::uniform_real_distribution<float> dist(-2.0f, 2.0f);

    for (std::size_t kc : {std::size_t{0}, std::size_t{3}, std::size_t{16}, std::size_t{256}}) {
        for (bool has_next : {false, true}) {
            CAPTURE(kc);
            CAPTURE(has_next);
            const std::size_t ldc = 20;
            std::vector<float> Ap(kc * 6 * 2), Bp(kc * 16);
            std::vector<float> C_want(6 * ldc), C_got(6 * ldc);
            for (float& v : Ap) v = dist(rng);
            for (float& v : Bp) v = dist(rng);
            for (float& v : C_want) v = dist(rng);
            C_got = C_want;

            const float* ap_next = has_next ? (Ap.data() + kc * 6) : nullptr;
            baseline::ukernel_6x16(kc, Ap.data(), Bp.data(), C_want.data(), ldc, true);
            ukernel_avx2_6x16_prefetch(kc, Ap.data(), Bp.data(), C_got.data(), ldc, true, ap_next);

            for (std::size_t i = 0; i < 6; ++i)
                for (std::size_t j = 0; j < 16; ++j)
                    CHECK(close_rel(C_got[i * ldc + j], C_want[i * ldc + j], 1e-4, 1e-4));
        }
    }
}

// ---------------------------------------------------------------- Task 5

TEST_CASE("task5: full BLIS 5-loop cache-blocked SGEMM (single- and multi-threaded)") {
    std::mt19937 rng(5105);
    std::uniform_real_distribution<float> dist(-1.5f, 1.5f);

    for (auto [M, N, K] : std::vector<std::tuple<std::size_t, std::size_t, std::size_t>>{
             {0, 0, 0}, {1, 1, 1}, {5, 7, 3}, {6, 16, 4}, {13, 33, 19},
             {97, 81, 65}, {192, 160, 260}}) {
        CAPTURE(M);
        CAPTURE(N);
        CAPTURE(K);
        std::vector<float> A(M * K), B(K * N);
        std::vector<float> C_want(M * N, -1.0f), C_st(M * N, -2.0f), C_mt(M * N, -3.0f);
        for (float& v : A) v = dist(rng);
        for (float& v : B) v = dist(rng);

        baseline::sgemm_naive(M, N, K, A.data(), B.data(), C_want.data());
        sgemm_blis_st(M, N, K, A.data(), B.data(), C_st.data());

        for (std::size_t idx = 0; idx < M * N; ++idx) {
            CHECK(close_rel(C_st[idx], C_want[idx], 1e-4, 1e-3));
        }

        if (M >= 97) {
            tira::test::with_thread_counts([&] {
                std::ranges::fill(C_mt, -3.0f);
                sgemm_blis_mt(M, N, K, A.data(), B.data(), C_mt.data());
                for (std::size_t idx = 0; idx < M * N; ++idx) {
                    CHECK(close_rel(C_mt[idx], C_want[idx], 1e-4, 1e-3));
                }
            });
        }
    }
}

// ---------------------------------------------------------------- Task 6

TEST_CASE("task6: llama.cpp-style Q4_0 / Q8_0 quantized GEMV (VNNI guarded + AVX2)") {
    CHECK(has_vnni_q4_symbol());
    std::mt19937 rng(5106);
    std::uniform_real_distribution<float> dist(-2.0f, 2.0f);

    for (auto [M, nb] : std::vector<std::pair<std::size_t, std::size_t>>{
             {0, 0}, {1, 1}, {3, 2}, {4, 5}, {17, 16}, {65, 33}}) {
        CAPTURE(M);
        CAPTURE(nb);
        const std::size_t K = nb * 32;
        std::vector<float> Wf(M * K), xf(K);
        for (float& v : Wf) v = dist(rng);
        for (float& v : xf) v = dist(rng);

        std::vector<BlockQ4> Wq(M * nb);
        std::vector<BlockQ8> xq(nb);
        for (std::size_t m = 0; m < M; ++m) {
            quantize_q4_row(std::span<const float>(Wf).subspan(m * K, K),
                            std::span<BlockQ4>(Wq).subspan(m * nb, nb));
        }
        quantize_q8_row(xf, xq);

        std::vector<float> y_want(M), y_got(M);
        baseline::q4_gemv(M, nb, Wq.data(), xq.data(), y_want.data());
        q4_gemv(M, nb, Wq.data(), xq.data(), y_got.data());

        for (std::size_t m = 0; m < M; ++m) {
            CHECK(close_rel(y_got[m], y_want[m], 1e-4, 1e-4));
            const float d = q4_dot(std::span<const BlockQ4>(Wq).subspan(m * nb, nb), xq);
            CHECK(close_rel(d, y_want[m], 1e-4, 1e-4));
        }
    }
}

// ---------------------------------------------------------------- Task 7

TEST_CASE("task7: T-MAC 2-bit and 4-bit multiplier-free vpshufb LUT GEMV") {
    std::mt19937 rng(5107);
    std::uniform_int_distribution<int> w2_dist(-2, 1);
    std::uniform_int_distribution<int> w4_dist(-8, 7);
    std::uniform_int_distribution<int> x_dist(-31, 31);
    std::uniform_real_distribution<float> s_dist(0.05f, 1.5f);

    for (auto [M, K] : std::vector<std::pair<std::size_t, std::size_t>>{
             {1, 4}, {17, 16}, {32, 64}, {65, 256}, {96, 512}}) {
        CAPTURE(M);
        CAPTURE(K);
        std::vector<std::int8_t> w2(M * K), w4(M * K), xq(K);
        std::vector<float> scales(M);
        for (auto& v : w2) v = static_cast<std::int8_t>(w2_dist(rng));
        for (auto& v : w4) v = static_cast<std::int8_t>(w4_dist(rng));
        for (auto& v : xq) v = static_cast<std::int8_t>(x_dist(rng));
        for (float& s : scales) s = s_dist(rng);
        const float x_scale = 0.25f;

        // 2-bit exact test (K=512 exercises multi-chunk int16->int32 flushing!)
        const TmacWeights2Bit packed = pack_tmac_2bit(M, K, w2, scales);
        std::vector<float> y_want(M), y_got(M);
        baseline::tmac_gemv_2bit(M, K, w2, scales, xq, x_scale, y_want);
        tmac_gemv_2bit(packed, xq, x_scale, y_got);
        for (std::size_t m = 0; m < M; ++m) {
            CHECK(close_rel(y_got[m], y_want[m], 1e-5, 1e-4));
        }

        // 4-bit exact test across [-8, +7]
        std::vector<float> y4_want(M), y4_got(M);
        baseline::tmac_gemv_2bit(M, K, w4, scales, xq, x_scale, y4_want);
        tmac_gemv_4bit(M, K, w4, scales, xq, x_scale, y4_got);
        for (std::size_t m = 0; m < M; ++m) {
            CHECK(close_rel(y4_got[m], y4_want[m], 1e-5, 1e-4));
        }
    }
}

// ---------------------------------------------------------------- Task 8

TEST_CASE("task8: fused GEMM epilogue (bias + SiLU + RMSNorm scaling)") {
    std::mt19937 rng(5108);
    std::uniform_real_distribution<float> dist(-1.5f, 1.5f);

    for (auto [M, N, K] : std::vector<std::tuple<std::size_t, std::size_t, std::size_t>>{
             {1, 1, 0}, {5, 7, 13}, {6, 16, 32}, {19, 37, 64}, {64, 80, 300}}) {
        CAPTURE(M);
        CAPTURE(N);
        CAPTURE(K);
        std::vector<float> A(M * K), B(K * N), bias(N), rms(M);
        for (float& v : A) v = dist(rng);
        for (float& v : B) v = dist(rng);
        for (float& v : bias) v = dist(rng) * 3.0f;  // span both positive & negative SiLU
        for (float& v : rms) v = 0.5f + std::fabs(dist(rng));

        std::vector<float> C_want(M * N, -1.0f), C_got(M * N, -2.0f);
        baseline::gemm_bias_silu_rmsnorm(M, N, K, A.data(), B.data(), bias.data(), rms.data(), C_want.data());
        gemm_bias_silu_rmsnorm(M, N, K, A.data(), B.data(), bias.data(), rms.data(), C_got.data());

        for (std::size_t idx = 0; idx < M * N; ++idx) {
            CHECK(close_rel(C_got[idx], C_want[idx], 2e-4, 2e-4));
        }
    }
}
