// Benchmarks for Week 51 (CPU Matrix Engines: BLIS, VNNI, T-MAC LUT & Fused Epilogue).
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <print>
#include <random>
#include <vector>

#include "asm_bench.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w51;

namespace {

bool approx_vec(const std::vector<float>& a, const std::vector<float>& b, float tol = 1e-2f) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); ++i) {
        const float lim = tol * std::max(1.0f, std::fabs(b[i]));
        if (std::fabs(a[i] - b[i]) > lim) return false;
    }
    return true;
}

bool bench_task1() {
    // Realistic BLIS packing workload (equal 256x256 A & B panels, non-4K-aliased stride
    // 1088 floats so L1d 4K-set conflicts don't mask the 6x8 AVX2 in-register transpose).
    const std::size_t mc = 192, kc = 256, nc = 192;
    const std::size_t lda = 1088, ldb = 1088;
    const int calls = 80;
    std::vector<float> A(mc * lda), B(kc * ldb);
    std::vector<float> Ap_w(mc * kc), Ap_g(mc * kc), Bp_w(kc * nc), Bp_g(kc * nc);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-1.0f, 1.0f);
            for (float& v : A) v = d(rng);
            for (float& v : B) v = d(rng);
        },
        [&] {
            for (int c = 0; c < calls; ++c) {
                baseline::pack_a_mr6(A.data(), lda, Ap_w.data(), mc, kc);
                baseline::pack_b_nr16(B.data(), ldb, Bp_w.data(), kc, nc);
            }
            tira::keep(Ap_w[0]);
            tira::keep(Bp_w[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) {
                pack_a_mr6(A.data(), lda, Ap_g.data(), mc, kc);
                pack_b_nr16(B.data(), ldb, Bp_g.data(), kc, nc);
            }
            tira::keep(Ap_g[0]);
            tira::keep(Bp_g[0]);
        },
        [&] { return Ap_g == Ap_w && Bp_g == Bp_w; }, 9, 511);
    return tira::report("task1 SIMD pack_a + pack_b", t, 1.15);
}

bool bench_task2() {
    const std::size_t kc = 256;
    const int calls = 3000;
    std::vector<float> Ap(6 * kc), Bp(kc * 16), Cw(6 * 16), Cg(6 * 16);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-1.0f, 1.0f);
            for (float& v : Ap) v = d(rng);
            for (float& v : Bp) v = d(rng);
        },
        [&] {
            for (int c = 0; c < calls; ++c) baseline::ukernel_6x16(kc, Ap.data(), Bp.data(), Cw.data(), 16, false);
            tira::keep(Cw[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) ukernel_avx2_6x16(kc, Ap.data(), Bp.data(), Cg.data(), 16, false);
            tira::keep(Cg[0]);
        },
        [&] { return approx_vec(Cg, Cw, 1e-3f); }, 9, 512);
    const double gflops = (2.0 * 6.0 * 16.0 * static_cast<double>(kc) * calls) / (t.yours * 1e9);
    const bool ok = tira::report("task2 AVX2 6x16 .S microkernel", t, 1.3);
    std::println("      AVX2 6x16 .S throughput: {:.1f} GFLOP/s (1 core)", gflops);
    return ok;
}

bool bench_task3() {
    const std::size_t kc = 256;
    const int calls = 600;
    std::vector<float> Ap(14 * kc), Bp(kc * 32), Cw(14 * 32), Cg(14 * 32);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-1.0f, 1.0f);
            for (float& v : Ap) v = d(rng);
            for (float& v : Bp) v = d(rng);
        },
        [&] {
            for (int c = 0; c < calls; ++c) baseline::ukernel_14x32(kc, Ap.data(), Bp.data(), Cw.data(), 32, false);
            tira::keep(Cw[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) ukernel_avx512_14x32(kc, Ap.data(), Bp.data(), Cg.data(), 32, false);
            tira::keep(Cg[0]);
        },
        [&] { return approx_vec(Cg, Cw, 1e-3f); }, 7, 513);
    const bool ok = tira::report(
        tira::asm_util::has_avx512f() ? "task3 AVX-512 14x32 {1to16}" : "task3 14x32 (AVX2 fallback)",
        t, 1.1);
    return ok;
}

bool bench_task4() {
    // Realistic large matrix stride (ldc = 1024 floats = 4 KB/row) across 256
    // strips (1.5 MB Ap > L2) so prefetcht0(C) and prefetcht1(Ap_next) shine.
    const std::size_t kc = 256;
    const std::size_t strips = 256;
    const std::size_t ldc = 1024;
    const int calls = 8;
    std::vector<float> Ap(strips * 6 * kc), Bp(kc * 16);
    std::vector<float> Cw(strips * 6 * ldc, 0.0f), Cg(strips * 6 * ldc, 0.0f);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-1.0f, 1.0f);
            for (float& v : Ap) v = d(rng);
            for (float& v : Bp) v = d(rng);
        },
        [&] {
            for (int c = 0; c < calls; ++c)
                for (std::size_t s = 0; s < strips; ++s)
                    baseline::ukernel_6x16(kc, Ap.data() + s * 6 * kc, Bp.data(),
                                           Cw.data() + s * 6 * ldc, ldc, false);
            tira::keep(Cw[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c)
                for (std::size_t s = 0; s < strips; ++s) {
                    const float* next = (s + 1 < strips) ? (Ap.data() + (s + 1) * 6 * kc) : nullptr;
                    ukernel_avx2_6x16_prefetch(kc, Ap.data() + s * 6 * kc, Bp.data(),
                                               Cg.data() + s * 6 * ldc, ldc, false, next);
                }
            tira::keep(Cg[0]);
        },
        [&] {
            for (std::size_t s = 0; s < strips; ++s)
                for (std::size_t i = 0; i < 6; ++i)
                    for (std::size_t j = 0; j < 16; ++j) {
                        const std::size_t idx = (s * 6 + i) * ldc + j;
                        if (std::fabs(Cg[idx] - Cw[idx]) > 1e-2f * std::max(1.0f, std::fabs(Cw[idx]))) return false;
                    }
            return true;
        },
        7, 514);
    const bool ok = tira::report("task4 prefetch choreography", t, 2.0);
    // Also report direct A/B against non-prefetched .S microkernel on the same streaming panels.
    auto t_ab = tira::compare(
        [&] {
            for (int c = 0; c < calls; ++c)
                for (std::size_t s = 0; s < strips; ++s)
                    ukernel_avx2_6x16(kc, Ap.data() + s * 6 * kc, Bp.data(),
                                      Cw.data() + s * 6 * ldc, ldc, false);
            tira::keep(Cw[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c)
                for (std::size_t s = 0; s < strips; ++s) {
                    const float* next = (s + 1 < strips) ? (Ap.data() + (s + 1) * 6 * kc) : nullptr;
                    ukernel_avx2_6x16_prefetch(kc, Ap.data() + s * 6 * kc, Bp.data(),
                                               Cg.data() + s * 6 * ldc, ldc, false, next);
                }
            tira::keep(Cg[0]);
        },
        7);
    std::println("      prefetch vs non-prefetched .S: {:.2f} ms -> {:.2f} ms ({:.2f}x)",
                 t_ab.baseline * 1e3, t_ab.yours * 1e3, t_ab.ratio);
    return ok;
}

bool bench_task5() {
    // 1024^3 (2.15 GFLOPs) exercises all 3 cache levels (L1d/L2/L3) cleanly and
    // keeps MT runtime ~4-5 ms for low measurement variance.
    const std::size_t M = 1024, N = 1024, K = 1024;
    std::vector<float> A(M * K), B(K * N), Cw(M * N), Cst(M * N), Cmt(M * N);
    auto t_st = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-1.0f, 1.0f);
            for (float& v : A) v = d(rng);
            for (float& v : B) v = d(rng);
        },
        [&] { baseline::sgemm_naive(M, N, K, A.data(), B.data(), Cw.data()); },
        [&] { sgemm_blis_st(M, N, K, A.data(), B.data(), Cst.data()); },
        [&] { return approx_vec(Cst, Cw, 1e-2f); }, 5, 5151);
    const double gflops_st = (2.0 * M * N * K) / (t_st.yours * 1e9);
    const bool ok_st = tira::report("task5A BLIS SGEMM 1024^3 (1T)", t_st, 2.0);
    std::println("      BLIS 1T throughput: {:.1f} GFLOP/s", gflops_st);

    auto t_mt = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-1.0f, 1.0f);
            for (float& v : A) v = d(rng);
            for (float& v : B) v = d(rng);
        },
        [&] { baseline::sgemm_naive(M, N, K, A.data(), B.data(), Cw.data()); },
        [&] { sgemm_blis_mt(M, N, K, A.data(), B.data(), Cmt.data()); },
        [&] { return approx_vec(Cmt, Cw, 1e-2f); }, 5, 5152);
    const double gflops_mt = (2.0 * M * N * K) / (t_mt.yours * 1e9);
    const bool ok_mt = tira::report("task5B BLIS SGEMM 1024^3 (MT)", t_mt, 6.0);
    std::println("      BLIS MT throughput: {:.1f} GFLOP/s", gflops_mt);
    return ok_st && ok_mt;
}

bool bench_task6() {
    const std::size_t M = 1024, nb = 64;  // K = 2048 (LLM MLP projection decode)
    const int calls = 25;
    std::vector<BlockQ4> W(M * nb);
    std::vector<BlockQ8> x(nb);
    std::vector<float> yw(M), yg(M);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-2.0f, 2.0f);
            std::vector<float> row(nb * 32);
            for (std::size_t m = 0; m < M; ++m) {
                for (float& v : row) v = d(rng);
                quantize_q4_row(row, std::span<BlockQ4>(W).subspan(m * nb, nb));
            }
            for (float& v : row) v = d(rng);
            quantize_q8_row(row, x);
        },
        [&] {
            for (int c = 0; c < calls; ++c) baseline::q4_gemv(M, nb, W.data(), x.data(), yw.data());
            tira::keep(yw[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) q4_gemv(M, nb, W.data(), x.data(), yg.data());
            tira::keep(yg[0]);
        },
        [&] { return approx_vec(yg, yw, 1e-3f); }, 7, 516);
    return tira::report("task6 Q4_0 GEMV (4-row .S)", t, 3.0);
}

bool bench_task7() {
    const std::size_t M = 1024, K = 2048;
    const int calls = 60;
    std::vector<std::int8_t> w_i2(M * K), xq(K);
    std::vector<float> scales(M), yw(M), yg(M);
    TmacWeights2Bit packed;
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_int_distribution<int> wd(-2, 1), xd(-31, 31);
            std::uniform_real_distribution<float> sd(0.05f, 1.0f);
            for (auto& v : w_i2) v = static_cast<std::int8_t>(wd(rng));
            for (auto& v : xq) v = static_cast<std::int8_t>(xd(rng));
            for (float& sc : scales) sc = sd(rng);
            packed = pack_tmac_2bit(M, K, w_i2, scales);
        },
        [&] {
            for (int c = 0; c < calls; ++c) baseline::tmac_gemv_2bit(M, K, w_i2, scales, xq, 0.25f, yw);
            tira::keep(yw[0]);
        },
        [&] {
            for (int c = 0; c < calls; ++c) tmac_gemv_2bit(packed, xq, 0.25f, yg);
            tira::keep(yg[0]);
        },
        [&] { return approx_vec(yg, yw, 1e-3f); }, 7, 517);
    return tira::report("task7 T-MAC 2-bit vpshufb LUT", t, 3.0);
}

bool bench_task8() {
    // Moderate K=64 with large M*N = 1024*1024 (4 MB output): epilogue DRAM + exp() matters!
    const std::size_t M = 1024, N = 1024, K = 64;
    std::vector<float> A(M * K), B(K * N), bias(N), rms(M), Cw(M * N), Cg(M * N);
    auto t = tira::compare_fresh(
        [&](std::uint64_t s) {
            std::mt19937 rng(static_cast<std::uint32_t>(s));
            std::uniform_real_distribution<float> d(-1.0f, 1.0f);
            for (float& v : A) v = d(rng);
            for (float& v : B) v = d(rng);
            for (float& v : bias) v = d(rng);
            for (float& v : rms) v = 0.5f + std::fabs(d(rng));
        },
        [&] { baseline::gemm_bias_silu_rmsnorm(M, N, K, A.data(), B.data(), bias.data(), rms.data(), Cw.data()); },
        [&] { gemm_bias_silu_rmsnorm(M, N, K, A.data(), B.data(), bias.data(), rms.data(), Cg.data()); },
        [&] { return approx_vec(Cg, Cw, 5e-3f); }, 7, 518);
    return tira::report("task8 fused bias+SiLU+RMSNorm", t, 1.3);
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
