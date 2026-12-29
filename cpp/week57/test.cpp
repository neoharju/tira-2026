// Tests for Week 57: FA4, FlashMLA, Speculative Tree Attention, Mirage MPK & Part VII Capstone.
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <numeric>
#include <random>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w57;

namespace {

using Rng = std::mt19937_64;

std::vector<float> random_normal(std::size_t n, float stddev, Rng& rng) {
    std::normal_distribution<float> dist(0.0f, stddev);
    std::vector<float> v(n);
    for (float& x : v) x = dist(rng);
    return v;
}

std::vector<half> to_halfs(const std::vector<float>& v) {
    std::vector<half> h(v.size());
    for (std::size_t i = 0; i < v.size(); ++i) h[i] = __float2half(v[i]);
    return h;
}

float max_abs_diff(const std::vector<float>& a, const std::vector<float>& b) {
    float m = 0.0f;
    for (std::size_t i = 0; i < a.size(); ++i) m = std::max(m, std::fabs(a[i] - b[i]));
    return m;
}

}  // namespace

TEST_CASE("task1 fused_norm_rope_kv") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5701);
    const int rows = tira::checked ? 8 : 32;
    const int d = tira::checked ? 128 : 512;
    const float eps = 1e-5f;

    const auto h_x = random_normal(static_cast<std::size_t>(rows) * d, 1.0f, rng);
    const auto h_res = random_normal(static_cast<std::size_t>(rows) * d, 1.0f, rng);
    const auto h_gam = random_normal(static_cast<std::size_t>(d), 0.5f, rng);
    std::vector<float> h_cos(static_cast<std::size_t>(rows) * (d / 2));
    std::vector<float> h_sin(static_cast<std::size_t>(rows) * (d / 2));
    for (int r = 0; r < rows; ++r) {
        for (int k = 0; k < d / 2; ++k) {
            const float theta = static_cast<float>(r + 1) * std::pow(10000.0f, -2.0f * k / d);
            h_cos[r * (d / 2) + k] = std::cos(theta);
            h_sin[r * (d / 2) + k] = std::sin(theta);
        }
    }

    const auto d_x = tira::to_gpu(stream, h_x);
    const auto d_res = tira::to_gpu(stream, h_res);
    const auto d_gam = tira::to_gpu(stream, h_gam);
    const auto d_cos = tira::to_gpu(stream, h_cos);
    const auto d_sin = tira::to_gpu(stream, h_sin);

    auto d_ro1 = tira::gpu_buffer<float>(stream, h_x.size());
    auto d_qo1 = tira::gpu_buffer<float>(stream, h_x.size());
    auto d_kv1 = tira::gpu_buffer<std::int8_t>(stream, h_x.size());
    auto d_sc1 = tira::gpu_buffer<float>(stream, rows);

    auto d_ro2 = tira::gpu_buffer<float>(stream, h_x.size());
    auto d_qo2 = tira::gpu_buffer<float>(stream, h_x.size());
    auto d_kv2 = tira::gpu_buffer<std::int8_t>(stream, h_x.size());
    auto d_sc2 = tira::gpu_buffer<float>(stream, rows);

    fused_norm_rope_kv(stream, rows, d, eps, d_x, d_res, d_gam, d_cos, d_sin, d_ro1, d_qo1, d_kv1, d_sc1);
    baseline::unfused_norm_rope_kv(stream, rows, d, eps, d_x, d_res, d_gam, d_cos, d_sin, d_ro2, d_qo2, d_kv2, d_sc2);

    CHECK(max_abs_diff(tira::to_host(stream, d_ro1), tira::to_host(stream, d_ro2)) < 1e-5f);
    CHECK(max_abs_diff(tira::to_host(stream, d_qo1), tira::to_host(stream, d_qo2)) < 1e-4f);
    CHECK(max_abs_diff(tira::to_host(stream, d_sc1), tira::to_host(stream, d_sc2)) < 1e-5f);
    const auto kv1 = tira::to_host(stream, d_kv1);
    const auto kv2 = tira::to_host(stream, d_kv2);
    int max_i8_diff = 0;
    for (std::size_t i = 0; i < kv1.size(); ++i) max_i8_diff = std::max(max_i8_diff, std::abs(kv1[i] - kv2[i]));
    CHECK(max_i8_diff <= 1);
}

TEST_CASE("task2 flash_attn_fwd") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5702);
    const int bh = tira::checked ? 2 : 4;
    const int seq = tira::checked ? 64 : 128;
    const int hd = 64;
    const auto h_q = to_halfs(random_normal(static_cast<std::size_t>(bh) * seq * hd, 0.5f, rng));
    const auto h_k = to_halfs(random_normal(static_cast<std::size_t>(bh) * seq * hd, 0.5f, rng));
    const auto h_v = to_halfs(random_normal(static_cast<std::size_t>(bh) * seq * hd, 0.5f, rng));
    const auto d_q = tira::to_gpu(stream, h_q);
    const auto d_k = tira::to_gpu(stream, h_k);
    const auto d_v = tira::to_gpu(stream, h_v);
    auto d_got = tira::gpu_buffer<float>(stream, h_q.size());
    auto d_ref = tira::gpu_buffer<float>(stream, h_q.size());

    for (bool causal : {false, true}) {
        flash_attn_fwd(stream, bh, seq, hd, causal, d_q, d_k, d_v, d_got);
        baseline::naive_attn_fwd(stream, bh, seq, hd, causal, d_q, d_k, d_v, d_ref);
        CHECK(max_abs_diff(tira::to_host(stream, d_got), tira::to_host(stream, d_ref)) < 3e-3f);
    }
}

TEST_CASE("task3 fa4_poly_exp2_and_cond_rescale") {
    cuda::stream stream{tira::gpu()};
    // 1. Verify degree-3 minimax polynomial exp2 accuracy across [-80, 10].
    std::vector<float> xs(4096);
    for (std::size_t i = 0; i < xs.size(); ++i) xs[i] = -80.0f + 90.0f * static_cast<float>(i) / 4095.0f;
    const auto d_x = tira::to_gpu(stream, xs);
    auto d_y = tira::gpu_buffer<float>(stream, xs.size());
    eval_fa4_poly_exp2(stream, d_x, d_y);
    const auto h_y = tira::to_host(stream, d_y);
    float max_rel = 0.0f;
    for (std::size_t i = 0; i < xs.size(); ++i) {
        const float exact = std::exp2(xs[i]);
        if (exact > 1e-30f) max_rel = std::max(max_rel, std::fabs(h_y[i] - exact) / exact);
    }
    CHECK(max_rel < 2e-4f);

    // 2. Verify FA4 polynomial + conditional rescaling attention matches exact reference (both normal & spiky logits!).
    Rng rng(5703);
    const int bh = tira::checked ? 2 : 4;
    const int seq = tira::checked ? 64 : 128;
    const int hd = 64;
    auto qf = random_normal(static_cast<std::size_t>(bh) * seq * hd, 0.7f, rng);
    auto kf = random_normal(static_cast<std::size_t>(bh) * seq * hd, 0.7f, rng);
    auto vf = random_normal(static_cast<std::size_t>(bh) * seq * hd, 0.5f, rng);
    // Inject a large spike in the final tile to force conditional rescaling branch to trigger!
    for (int b = 0; b < bh; ++b) {
        for (int d = 0; d < hd; ++d) kf[(b * seq + seq - 1) * hd + d] = qf[(b * seq + 0) * hd + d] * 3.0f;
    }
    const auto d_q = tira::to_gpu(stream, to_halfs(qf));
    const auto d_k = tira::to_gpu(stream, to_halfs(kf));
    const auto d_v = tira::to_gpu(stream, to_halfs(vf));
    auto d_got = tira::gpu_buffer<float>(stream, qf.size());
    auto d_ref = tira::gpu_buffer<float>(stream, qf.size());

    for (bool causal : {false, true}) {
        flash_attn_fa4(stream, bh, seq, hd, causal, d_q, d_k, d_v, d_got);
        baseline::naive_attn_fwd(stream, bh, seq, hd, causal, d_q, d_k, d_v, d_ref);
        CHECK(max_abs_diff(tira::to_host(stream, d_got), tira::to_host(stream, d_ref)) < 4e-3f);
    }
}

TEST_CASE("task4 flash_mla_paged_decode") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5704);
    const MlaConfig cfg{
        .batch = 2,
        .num_heads = tira::checked ? 2 : 4,
        .d_latent = 64,
        .d_rope = 32,
        .max_blocks = tira::checked ? 4 : 8,
        .num_splits = tira::checked ? 2 : 4,
    };
    const int num_blocks = cfg.batch * cfg.max_blocks;
    const int d_tot = cfg.d_latent + cfg.d_rope;
    const auto h_q = random_normal(static_cast<std::size_t>(cfg.batch) * cfg.num_heads * d_tot, 0.5f, rng);
    const auto h_kv = random_normal(static_cast<std::size_t>(num_blocks) * 64 * d_tot, 0.4f, rng);

    // Permuted page table to verify non-contiguous paged addressing!
    std::vector<int> h_bt(static_cast<std::size_t>(cfg.batch) * cfg.max_blocks);
    std::iota(h_bt.begin(), h_bt.end(), 0);
    std::shuffle(h_bt.begin(), h_bt.end(), rng);
    const std::vector<int> h_lens = tira::checked ? std::vector<int>{130, 195} : std::vector<int>{311, 450};

    const auto d_q = tira::to_gpu(stream, h_q);
    const auto d_kv = tira::to_gpu(stream, h_kv);
    const auto d_bt = tira::to_gpu(stream, h_bt);
    const auto d_lens = tira::to_gpu(stream, h_lens);

    const std::size_t bh = static_cast<std::size_t>(cfg.batch) * cfg.num_heads;
    auto d_po = tira::gpu_buffer<float>(stream, bh * cfg.num_splits * cfg.d_latent);
    auto d_plse = tira::gpu_buffer<float>(stream, bh * cfg.num_splits);
    auto d_got = tira::gpu_buffer<float>(stream, bh * cfg.d_latent);
    auto d_ref = tira::gpu_buffer<float>(stream, bh * cfg.d_latent);

    flash_mla_decode(stream, cfg, d_q, d_kv, d_bt, d_lens, d_po, d_plse, d_got);
    baseline::flash_mla_unsplit(stream, cfg, d_q, d_kv, d_bt, d_lens, d_ref);
    CHECK(max_abs_diff(tira::to_host(stream, d_got), tira::to_host(stream, d_ref)) < 1e-4f);
}

TEST_CASE("task5 spec_tree_verify") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5705);
    const int num_heads = tira::checked ? 2 : 4;
    const int prefix_len = tira::checked ? 48 : 96;
    const int tree_len = 15;  // binary tree of depth 4 (root 0, children 2i+1, 2i+2)
    const int hd = 64;

    std::vector<std::uint64_t> h_mask(tree_len, 0ull);
    for (int i = 0; i < tree_len; ++i) {
        int cur = i;
        while (true) {
            h_mask[i] |= (1ull << cur);
            if (cur == 0) break;
            cur = (cur - 1) / 2;
        }
    }

    const auto d_qt = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * tree_len * hd, 0.5f, rng));
    const auto d_kp = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * prefix_len * hd, 0.5f, rng));
    const auto d_vp = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * prefix_len * hd, 0.5f, rng));
    const auto d_kt = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * tree_len * hd, 0.5f, rng));
    const auto d_vt = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * tree_len * hd, 0.5f, rng));
    const auto d_mask = tira::to_gpu(stream, h_mask);
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_heads) * tree_len * hd);
    auto d_ref = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_heads) * tree_len * hd);

    spec_tree_verify(stream, num_heads, prefix_len, tree_len, hd, d_qt, d_kp, d_vp, d_kt, d_vt, d_mask, d_got);
    baseline::spec_tree_naive(stream, num_heads, prefix_len, tree_len, hd, d_qt, d_kp, d_vp, d_kt, d_vt, d_mask, d_ref);
    CHECK(max_abs_diff(tira::to_host(stream, d_got), tira::to_host(stream, d_ref)) < 1e-4f);
}

TEST_CASE("task6 mpk_persistent_megakernel") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5706);
    const int d = 128;
    const int ffn_dim = tira::checked ? 128 : 256;
    const int num_reqs = tira::checked ? 4 : 12;
    const float eps = 1e-5f;

    const auto d_gam = tira::to_gpu(stream, random_normal(d, 0.5f, rng));
    const auto d_wg = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(ffn_dim) * d, 0.2f, rng));
    const auto d_wu = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(ffn_dim) * d, 0.2f, rng));
    auto d_x_all = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_reqs) * d, 1.0f, rng));
    auto d_norm = tira::gpu_buffer<float>(stream, d);
    auto d_gate = tira::gpu_buffer<float>(stream, ffn_dim);
    auto d_up = tira::gpu_buffer<float>(stream, ffn_dim);
    auto d_out_mpk = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_reqs) * ffn_dim);
    auto d_out_ref = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_reqs) * ffn_dim);

    std::vector<MpkRequest> reqs_mpk(num_reqs), reqs_ref(num_reqs);
    for (int r = 0; r < num_reqs; ++r) {
        reqs_mpk[r] = {d_x_all.data() + r * d, d_gam.data(), d_wg.data(), d_wu.data(),
                       d_norm.data(), d_gate.data(), d_up.data(), d_out_mpk.data() + r * ffn_dim, d, ffn_dim, eps};
        reqs_ref[r] = reqs_mpk[r];
        reqs_ref[r].out = d_out_ref.data() + r * ffn_dim;
    }

    mpk_run_requests(stream, reqs_mpk.data(), num_reqs);
    baseline::mpk_multi_kernel(stream, reqs_ref.data(), num_reqs);
    stream.sync();

    CHECK(max_abs_diff(tira::to_host(stream, d_out_mpk), tira::to_host(stream, d_out_ref)) < 1e-3f);
}

TEST_CASE("task7 decode_attn_stall_surgery") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5707);
    const int num_heads = tira::checked ? 4 : 16;
    const int seq_len = tira::checked ? 64 : 512;
    const int hd = 128;

    const auto d_q = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * hd, 0.5f, rng));
    const auto d_k = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * seq_len * hd, 0.5f, rng));
    const auto d_v = tira::to_gpu(stream, random_normal(static_cast<std::size_t>(num_heads) * seq_len * hd, 0.5f, rng));
    auto d_got = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_heads) * hd);
    auto d_ref = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_heads) * hd);

    decode_attn_stall_free(stream, num_heads, seq_len, hd, d_q, d_k, d_v, d_got);
    baseline::naive_decode_attn(stream, num_heads, seq_len, hd, d_q, d_k, d_v, d_ref);
    CHECK(max_abs_diff(tira::to_host(stream, d_got), tira::to_host(stream, d_ref)) < 1e-4f);
}

TEST_CASE("task8 capstone_transformer_decode") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5708);
    const TransformerConfig cfg{
        .d = 256,
        .num_heads = 4,
        .head_dim = 64,
        .ffn_dim = tira::checked ? 256 : 512,
        .max_seq = tira::checked ? 32 : 128,
        .pos = tira::checked ? 15 : 63,
        .eps = 1e-5f,
    };

    const auto h_x = random_normal(cfg.d, 0.8f, rng);
    const auto h_gam1 = random_normal(cfg.d, 0.5f, rng);
    const auto h_gam2 = random_normal(cfg.d, 0.5f, rng);
    std::uniform_int_distribution<int> idist(-32, 32);
    std::vector<std::int8_t> h_wqkv(static_cast<std::size_t>(3 * cfg.d) * cfg.d);
    for (auto& v : h_wqkv) v = static_cast<std::int8_t>(idist(rng));
    std::vector<float> h_sqkv(3 * cfg.d, 0.01f);
    const auto h_wo = random_normal(static_cast<std::size_t>(cfg.d) * cfg.d, 0.08f, rng);
    const auto h_wg = random_normal(static_cast<std::size_t>(cfg.ffn_dim) * cfg.d, 0.08f, rng);
    const auto h_wu = random_normal(static_cast<std::size_t>(cfg.ffn_dim) * cfg.d, 0.08f, rng);
    const auto h_wd = random_normal(static_cast<std::size_t>(cfg.d) * cfg.ffn_dim, 0.08f, rng);

    std::vector<float> h_cos(cfg.head_dim / 2), h_sin(cfg.head_dim / 2);
    for (int k = 0; k < cfg.head_dim / 2; ++k) {
        const float th = static_cast<float>(cfg.pos + 1) * std::pow(10000.0f, -2.0f * k / cfg.head_dim);
        h_cos[k] = std::cos(th);
        h_sin[k] = std::sin(th);
    }

    const auto h_kc = random_normal(static_cast<std::size_t>(cfg.max_seq) * cfg.d, 0.4f, rng);
    const auto h_vc = random_normal(static_cast<std::size_t>(cfg.max_seq) * cfg.d, 0.4f, rng);

    const auto d_x = tira::to_gpu(stream, h_x);
    const auto d_gam1 = tira::to_gpu(stream, h_gam1);
    const auto d_gam2 = tira::to_gpu(stream, h_gam2);
    const auto d_wqkv = tira::to_gpu(stream, h_wqkv);
    const auto d_sqkv = tira::to_gpu(stream, h_sqkv);
    const auto d_wo = tira::to_gpu(stream, h_wo);
    const auto d_wg = tira::to_gpu(stream, h_wg);
    const auto d_wu = tira::to_gpu(stream, h_wu);
    const auto d_wd = tira::to_gpu(stream, h_wd);
    const auto d_cos = tira::to_gpu(stream, h_cos);
    const auto d_sin = tira::to_gpu(stream, h_sin);

    TransformerLayerWeights w{d_gam1, d_wqkv, d_sqkv, d_wo, d_gam2, d_wg, d_wu, d_wd, d_cos, d_sin};

    auto d_kc1 = tira::to_gpu(stream, h_kc), d_vc1 = tira::to_gpu(stream, h_vc);
    auto d_kc2 = tira::to_gpu(stream, h_kc), d_vc2 = tira::to_gpu(stream, h_vc);
    auto d_hn = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_qb = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_ao = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_x1 = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_h2 = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_fm = tira::gpu_buffer<float>(stream, cfg.ffn_dim);
    auto d_bar = tira::gpu_buffer<int>(stream, 8);
    TransformerLayerScratch scratch{d_hn, d_qb, d_ao, d_x1, d_h2, d_fm, d_bar};

    auto d_out_cap = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_out_ref = tira::gpu_buffer<float>(stream, cfg.d);

    capstone_transformer_decode(stream, cfg, d_x, w, d_kc1, d_vc1, scratch, d_out_cap);
    baseline::unfused_transformer_decode(stream, cfg, d_x, w, d_kc2, d_vc2, scratch, d_out_ref);

    CHECK(max_abs_diff(tira::to_host(stream, d_out_cap), tira::to_host(stream, d_out_ref)) < 2e-3f);
}
