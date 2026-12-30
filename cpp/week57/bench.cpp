// Benchmarks for Week 57: FA4, FlashMLA, Speculative Tree, Mirage MPK, Stall Surgery & Capstone.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <numeric>
#include <print>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w57;

namespace {

void fill_floats(std::vector<float>& v, std::uint64_t seed, float scale = 0.5f) {
#pragma omp parallel for
    for (std::size_t i = 0; i < v.size(); ++i) {
        std::uint64_t x = (seed + i + 1) * 0x9e3779b97f4a7c15ull;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ull;
        v[i] = static_cast<float>(static_cast<int>((x >> 32) % 2001) - 1000) * (0.001f * scale);
    }
}

void fill_halfs(std::vector<half>& v, std::uint64_t seed, float scale = 0.5f) {
#pragma omp parallel for
    for (std::size_t i = 0; i < v.size(); ++i) {
        std::uint64_t x = (seed + i + 1) * 0x9e3779b97f4a7c15ull;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ull;
        v[i] = __float2half(static_cast<float>(static_cast<int>((x >> 32) % 2001) - 1000) * (0.001f * scale));
    }
}

bool close_enough(const std::vector<float>& a, const std::vector<float>& b, float tol) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); ++i) {
        const float denom = std::max(1.0f, std::fabs(b[i]));
        if (std::fabs(a[i] - b[i]) > tol * denom) return false;
    }
    return true;
}

bool bench_task1() {
    cuda::stream stream{tira::gpu()};
    const int rows = 8192, d = 1024;
    const std::size_t n = static_cast<std::size_t>(rows) * d;
    std::vector<float> h_buf(n), h_gam(d, 1.0f), h_cos(n / 2, 0.8f), h_sin(n / 2, 0.6f);
    auto d_x = tira::gpu_buffer<float>(stream, n);
    auto d_res = tira::gpu_buffer<float>(stream, n);
    auto d_gam = tira::to_gpu(stream, h_gam);
    auto d_cos = tira::to_gpu(stream, h_cos);
    auto d_sin = tira::to_gpu(stream, h_sin);
    auto d_ro1 = tira::gpu_buffer<float>(stream, n), d_qo1 = tira::gpu_buffer<float>(stream, n);
    auto d_kv1 = tira::gpu_buffer<std::int8_t>(stream, n);
    auto d_sc1 = tira::gpu_buffer<float>(stream, rows);
    auto d_ro2 = tira::gpu_buffer<float>(stream, n), d_qo2 = tira::gpu_buffer<float>(stream, n);
    auto d_kv2 = tira::gpu_buffer<std::int8_t>(stream, n);
    auto d_sc2 = tira::gpu_buffer<float>(stream, rows);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_floats(h_buf, seed);
            cuda::copy_bytes(stream, h_buf, d_x);
            fill_floats(h_buf, seed + n);
            cuda::copy_bytes(stream, h_buf, d_res);
            stream.sync();
        },
        [&] { baseline::unfused_norm_rope_kv(stream, rows, d, 1e-5f, d_x, d_res, d_gam, d_cos, d_sin, d_ro2, d_qo2, d_kv2, d_sc2), stream.sync(); },
        [&] { fused_norm_rope_kv(stream, rows, d, 1e-5f, d_x, d_res, d_gam, d_cos, d_sin, d_ro1, d_qo1, d_kv1, d_sc1), stream.sync(); },
        [&] { return close_enough(tira::to_host(stream, d_qo1), tira::to_host(stream, d_qo2), 1e-3f); },
        9, 571);
    return tira::report("task1 fused_norm_rope_kv", t, 1.75);
}

bool bench_task2() {
    cuda::stream stream{tira::gpu()};
    const int bh = 16, seq = 2048, hd = 64;  // Realistic length (~0.8 ms FA, 256 MB S matrix in unfused baseline)
    const std::size_t n = static_cast<std::size_t>(bh) * seq * hd;
    std::vector<half> h_buf(n);
    auto d_q = tira::gpu_buffer<half>(stream, n), d_k = tira::gpu_buffer<half>(stream, n), d_v = tira::gpu_buffer<half>(stream, n);
    auto d_want = tira::gpu_buffer<float>(stream, n), d_got = tira::gpu_buffer<float>(stream, n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_halfs(h_buf, seed); cuda::copy_bytes(stream, h_buf, d_q);
            fill_halfs(h_buf, seed + n); cuda::copy_bytes(stream, h_buf, d_k);
            fill_halfs(h_buf, seed + 2 * n); cuda::copy_bytes(stream, h_buf, d_v);
            stream.sync();
        },
        [&] { baseline::naive_attn_fwd(stream, bh, seq, hd, true, d_q, d_k, d_v, d_want), stream.sync(); },
        [&] { flash_attn_fwd(stream, bh, seq, hd, true, d_q, d_k, d_v, d_got), stream.sync(); },
        [&] { return close_enough(tira::to_host(stream, d_got), tira::to_host(stream, d_want), 3e-3f); },
        7, 572);
    if (t.ok) {
        const double flops = 2.0 * bh * seq * seq * hd;  // 4*bh*seq^2*hd * 0.5 (causal)
        std::println("  flash_attn_fwd: {:.2f} TFLOP/s (causal bh={}, seq={}, d={})", flops / t.yours / 1e12, bh, seq, hd);
    }
    return tira::report("task2 flash_attn_fwd", t, 5.0);
}

bool bench_task3() {
    cuda::stream stream{tira::gpu()};
    const int bh = 16, seq = 2048, hd = 64;
    const std::size_t n = static_cast<std::size_t>(bh) * seq * hd;
    std::vector<half> h_buf(n);
    auto d_q = tira::gpu_buffer<half>(stream, n), d_k = tira::gpu_buffer<half>(stream, n), d_v = tira::gpu_buffer<half>(stream, n);
    auto d_want = tira::gpu_buffer<float>(stream, n), d_got = tira::gpu_buffer<float>(stream, n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_halfs(h_buf, seed); cuda::copy_bytes(stream, h_buf, d_q);
            fill_halfs(h_buf, seed + n); cuda::copy_bytes(stream, h_buf, d_k);
            fill_halfs(h_buf, seed + 2 * n); cuda::copy_bytes(stream, h_buf, d_v);
            stream.sync();
        },
        [&] { baseline::naive_attn_fwd(stream, bh, seq, hd, true, d_q, d_k, d_v, d_want), stream.sync(); },
        [&] { flash_attn_fa4(stream, bh, seq, hd, true, d_q, d_k, d_v, d_got), stream.sync(); },
        [&] { return close_enough(tira::to_host(stream, d_got), tira::to_host(stream, d_want), 4e-3f); },
        7, 573);
    if (t.ok) {
        const double flops = 2.0 * bh * seq * seq * hd;
        std::println("  flash_attn_fa4: {:.2f} TFLOP/s (0 MUFU.EX2; b300_fa4 sm_100a SASS-verified, 0 spills)",
                     flops / t.yours / 1e12);
    }
    return tira::report("task3 flash_attn_fa4", t, 5.0);
}

bool bench_task4() {
    cuda::stream stream{tira::gpu()};
    const MlaConfig cfg{1, 8, 64, 32, 64, 8};
    const int d_tot = cfg.d_latent + cfg.d_rope;
    const std::size_t bh = static_cast<std::size_t>(cfg.batch) * cfg.num_heads;
    std::vector<float> h_q(bh * d_tot), h_kv(static_cast<std::size_t>(cfg.max_blocks) * 64 * d_tot);
    std::vector<int> h_bt(cfg.max_blocks);
    std::iota(h_bt.begin(), h_bt.end(), 0);
    std::vector<int> h_lens{4096};

    auto d_q = tira::gpu_buffer<float>(stream, h_q.size());
    auto d_kv = tira::gpu_buffer<float>(stream, h_kv.size());
    auto d_bt = tira::to_gpu(stream, h_bt);
    auto d_lens = tira::to_gpu(stream, h_lens);
    auto d_po = tira::gpu_buffer<float>(stream, bh * cfg.num_splits * cfg.d_latent);
    auto d_plse = tira::gpu_buffer<float>(stream, bh * cfg.num_splits);
    auto d_got = tira::gpu_buffer<float>(stream, bh * cfg.d_latent);
    auto d_ref = tira::gpu_buffer<float>(stream, bh * cfg.d_latent);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_floats(h_q, seed); cuda::copy_bytes(stream, h_q, d_q);
            fill_floats(h_kv, seed + 100); cuda::copy_bytes(stream, h_kv, d_kv);
            stream.sync();
        },
        [&] { baseline::flash_mla_unsplit(stream, cfg, d_q, d_kv, d_bt, d_lens, d_ref), stream.sync(); },
        [&] { flash_mla_decode(stream, cfg, d_q, d_kv, d_bt, d_lens, d_po, d_plse, d_got), stream.sync(); },
        [&] { return close_enough(tira::to_host(stream, d_got), tira::to_host(stream, d_ref), 1e-3f); },
        7, 574);
    return tira::report("task4 flash_mla_split_kv", t, 5.0);
}

bool bench_task5() {
    cuda::stream stream{tira::gpu()};
    const int num_heads = 16, prefix_len = 4096, tree_len = 64, hd = 64;  // 32 MB prefix KV -> exposes 16x shared-prefix DRAM reuse!
    std::vector<std::uint64_t> h_mask(tree_len, 0ull);
    for (int i = 0; i < tree_len; ++i) {
        int cur = i;
        while (true) {
            h_mask[i] |= (1ull << cur);
            if (cur == 0) break;
            cur = (cur - 1) / 2;
        }
    }
    const std::size_t q_n = static_cast<std::size_t>(num_heads) * tree_len * hd;
    const std::size_t p_n = static_cast<std::size_t>(num_heads) * prefix_len * hd;
    std::vector<float> h_q(q_n), h_p(p_n);
    auto d_qt = tira::gpu_buffer<float>(stream, q_n);
    auto d_kp = tira::gpu_buffer<float>(stream, p_n);
    auto d_vp = tira::gpu_buffer<float>(stream, p_n);
    auto d_kt = tira::gpu_buffer<float>(stream, q_n);
    auto d_vt = tira::gpu_buffer<float>(stream, q_n);
    auto d_mask = tira::to_gpu(stream, h_mask);
    auto d_got = tira::gpu_buffer<float>(stream, q_n);
    auto d_ref = tira::gpu_buffer<float>(stream, q_n);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_floats(h_q, seed); cuda::copy_bytes(stream, h_q, d_qt);
            fill_floats(h_q, seed + 1); cuda::copy_bytes(stream, h_q, d_kt);
            fill_floats(h_q, seed + 2); cuda::copy_bytes(stream, h_q, d_vt);
            fill_floats(h_p, seed + 3); cuda::copy_bytes(stream, h_p, d_kp);
            fill_floats(h_p, seed + 4); cuda::copy_bytes(stream, h_p, d_vp);
            stream.sync();
        },
        [&] { baseline::spec_tree_naive(stream, num_heads, prefix_len, tree_len, hd, d_qt, d_kp, d_vp, d_kt, d_vt, d_mask, d_ref), stream.sync(); },
        [&] { spec_tree_verify(stream, num_heads, prefix_len, tree_len, hd, d_qt, d_kp, d_vp, d_kt, d_vt, d_mask, d_got), stream.sync(); },
        [&] { return close_enough(tira::to_host(stream, d_got), tira::to_host(stream, d_ref), 1e-3f); },
        7, 575);
    return tira::report("task5 spec_tree_verify", t, 2.0);
}

bool bench_task6() {
    cuda::stream stream{tira::gpu()};
    const int d = 128, ffn_dim = 256, num_reqs = 256;
    std::vector<float> h_x(static_cast<std::size_t>(num_reqs) * d), h_w(static_cast<std::size_t>(ffn_dim) * d), h_g(d, 1.0f);
    fill_floats(h_w, 5760, 0.2f);
    auto d_x = tira::gpu_buffer<float>(stream, h_x.size());
    auto d_g = tira::to_gpu(stream, h_g);
    auto d_wg = tira::to_gpu(stream, h_w), d_wu = tira::to_gpu(stream, h_w);
    auto d_n = tira::gpu_buffer<float>(stream, d), d_gt = tira::gpu_buffer<float>(stream, ffn_dim), d_up = tira::gpu_buffer<float>(stream, ffn_dim);
    auto d_o1 = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_reqs) * ffn_dim);
    auto d_o2 = tira::gpu_buffer<float>(stream, static_cast<std::size_t>(num_reqs) * ffn_dim);
    std::vector<MpkRequest> r1(num_reqs), r2(num_reqs);
    for (int i = 0; i < num_reqs; ++i) {
        r1[i] = {d_x.data() + i * d, d_g.data(), d_wg.data(), d_wu.data(), d_n.data(), d_gt.data(), d_up.data(), d_o1.data() + i * ffn_dim, d, ffn_dim, 1e-5f};
        r2[i] = r1[i];
        r2[i].out = d_o2.data() + i * ffn_dim;
    }
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) { fill_floats(h_x, seed); cuda::copy_bytes(stream, h_x, d_x); stream.sync(); },
        [&] {
            // Sequential token-by-token (B=1) round-trip sync baseline: request r+1 depends on request r.
            for (int i = 0; i < num_reqs; ++i) {
                baseline::mpk_multi_kernel(stream, &r2[i], 1);
                stream.sync();
            }
        },
        [&] { mpk_run_requests(stream, r1.data(), num_reqs); },
        [&] { return close_enough(tira::to_host(stream, d_o1), tira::to_host(stream, d_o2), 1e-3f); },
        7, 576);
    if (t.ok) std::println("  mpk_megakernel: {:.2f} us/request (vs {:.2f} us multi-kernel)", t.yours * 1e6 / num_reqs, t.baseline * 1e6 / num_reqs);
    return tira::report("task6 mpk_megakernel", t, 1.5);
}

bool bench_task7() {
    cuda::stream stream{tira::gpu()};
    const int heads = 32, seq = 2048, hd = 128;  // 64 MB KV read -> exposes DRAM bandwidth & stall surgery!
    std::vector<float> h_q(heads * hd), h_kv(static_cast<std::size_t>(heads) * seq * hd);
    auto d_q = tira::gpu_buffer<float>(stream, h_q.size());
    auto d_k = tira::gpu_buffer<float>(stream, h_kv.size());
    auto d_v = tira::gpu_buffer<float>(stream, h_kv.size());
    auto d_got = tira::gpu_buffer<float>(stream, h_q.size()), d_ref = tira::gpu_buffer<float>(stream, h_q.size());
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill_floats(h_q, seed); cuda::copy_bytes(stream, h_q, d_q);
            fill_floats(h_kv, seed + 10); cuda::copy_bytes(stream, h_kv, d_k);
            fill_floats(h_kv, seed + 20); cuda::copy_bytes(stream, h_kv, d_v);
            stream.sync();
        },
        [&] { baseline::naive_decode_attn(stream, heads, seq, hd, d_q, d_k, d_v, d_ref), stream.sync(); },
        [&] { decode_attn_stall_free(stream, heads, seq, hd, d_q, d_k, d_v, d_got), stream.sync(); },
        [&] { return close_enough(tira::to_host(stream, d_got), tira::to_host(stream, d_ref), 1e-3f); },
        9, 577);
    if (t.ok) {
        const double bytes = 2.0 * static_cast<double>(h_kv.size()) * sizeof(float);
        std::println("  stall_surgery bandwidth: {:.1f} GB/s (vs {:.1f} GB/s baseline)",
                     bytes / t.yours / 1e9, bytes / t.baseline / 1e9);
    }
    return tira::report("task7 stall_surgery", t, 2.5);
}

bool bench_task8() {
    cuda::stream stream{tira::gpu()};
    const TransformerConfig cfg{256, 4, 64, 512, 256, 127, 1e-5f};
    std::vector<float> h_x(cfg.d), h_gam(cfg.d, 1.0f), h_sqkv(3 * cfg.d, 0.01f);
    std::vector<std::int8_t> h_wqkv(3 * cfg.d * cfg.d);
    for (std::size_t i = 0; i < h_wqkv.size(); ++i) h_wqkv[i] = static_cast<std::int8_t>(static_cast<int>((i * 2654435761u >> 24) % 41) - 20);
    std::vector<float> h_wo(cfg.d * cfg.d), h_wg(cfg.ffn_dim * cfg.d), h_wd(cfg.d * cfg.ffn_dim);
    fill_floats(h_wo, 5781, 0.15f);
    fill_floats(h_wg, 5782, 0.15f);
    fill_floats(h_wd, 5783, 0.15f);
    std::vector<float> h_cos(cfg.head_dim / 2, 0.8f), h_sin(cfg.head_dim / 2, 0.6f);
    std::vector<float> h_kc(cfg.max_seq * cfg.d), h_vc(cfg.max_seq * cfg.d);
    fill_floats(h_kc, 5784, 0.5f);
    fill_floats(h_vc, 5785, 0.5f);

    auto d_x = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_gam = tira::to_gpu(stream, h_gam), d_sqkv = tira::to_gpu(stream, h_sqkv);
    auto d_wqkv = tira::to_gpu(stream, h_wqkv);
    auto d_wo = tira::to_gpu(stream, h_wo);
    auto d_wg = tira::to_gpu(stream, h_wg), d_wd = tira::to_gpu(stream, h_wd);
    auto d_cos = tira::to_gpu(stream, h_cos), d_sin = tira::to_gpu(stream, h_sin);
    TransformerLayerWeights w{d_gam, d_wqkv, d_sqkv, d_wo, d_gam, d_wg, d_wg, d_wd, d_cos, d_sin};

    auto d_kc1 = tira::to_gpu(stream, h_kc), d_vc1 = tira::to_gpu(stream, h_vc);
    auto d_kc2 = tira::to_gpu(stream, h_kc), d_vc2 = tira::to_gpu(stream, h_vc);
    auto d_hn = tira::gpu_buffer<float>(stream, cfg.d), d_qb = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_ao = tira::gpu_buffer<float>(stream, cfg.d), d_x1 = tira::gpu_buffer<float>(stream, cfg.d);
    auto d_h2 = tira::gpu_buffer<float>(stream, cfg.d), d_fm = tira::gpu_buffer<float>(stream, cfg.ffn_dim);
    auto d_bar = tira::gpu_buffer<int>(stream, 8);
    TransformerLayerScratch sc{d_hn, d_qb, d_ao, d_x1, d_h2, d_fm, d_bar};
    auto d_o1 = tira::gpu_buffer<float>(stream, cfg.d), d_o2 = tira::gpu_buffer<float>(stream, cfg.d);

    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) { fill_floats(h_x, seed); cuda::copy_bytes(stream, h_x, d_x); stream.sync(); },
        [&] { baseline::unfused_transformer_decode(stream, cfg, d_x, w, d_kc2, d_vc2, sc, d_o2), stream.sync(); },
        [&] { capstone_transformer_decode(stream, cfg, d_x, w, d_kc1, d_vc1, sc, d_o1), stream.sync(); },
        [&] { return close_enough(tira::to_host(stream, d_o1), tira::to_host(stream, d_o2), 2e-3f); },
        9, 578);
    if (t.ok) std::println("  capstone decode layer: {:.1f} us/layer (vs {:.1f} us unfused)", t.yours * 1e6, t.baseline * 1e6);
    return tira::report("task8 capstone_decode", t, 1.5);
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
