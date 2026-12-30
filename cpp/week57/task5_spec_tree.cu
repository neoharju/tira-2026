// Task 5: Speculative decoding tree-attention verification kernel.
// Packs 16 draft tokens per 128-thread CTA (4 warps x 4 draft tokens/warp, 8 lanes/draft token):
//   - 16x shared KV-prefix DRAM reuse via double-buffered 128-bit coalesced loads (1 barrier/tile!)
//   - Balanced CTA grid (64 CTAs on 16 heads x 64 draft tokens -> zero 2:1 SM tail imbalance!)
//   - 8 lanes/token (2x float4 = 8 floats/lane -> 0-bank-conflict multicast broadcast LDS.128!)
//   - Only 3 __shfl_xor_sync steps (off=4,2,1) per token -> 6.7x fewer warp shuffles!
//   - Compile-time unrolled full-tile online softmax (zero dynamic-index branch mux on scores[8]!)
//   - PTX bfe.u64 ancestor bitmask tests across the draft tree with zero warp divergence.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kD = 64;
constexpr int kLanesPerToken = 8;                    // 8 lanes * 8 floats/lane = 64 head_dim
constexpr int kTokensPerWarp = 32 / kLanesPerToken;  // 4 draft tokens per warp
constexpr int kWarpsPerCta = 4;
constexpr int kThreads = kWarpsPerCta * 32;          // 128 threads -> 16 draft tokens per CTA
constexpr int kTokensPerCta = kWarpsPerCta * kTokensPerWarp;
constexpr int kTile = 8;                             // 8 tokens * 64 floats = 128 float4s (1/thread!)
constexpr float kLog2E = 1.4426950408889634074f;

__device__ __forceinline__ std::uint32_t bit_extract_u64(std::uint64_t mask, std::uint32_t pos) {
    std::uint64_t bit;
    asm("bfe.u64 %0, %1, %2, 1;" : "=l"(bit) : "l"(mask), "r"(pos));
    return static_cast<std::uint32_t>(bit);
}

// Grid: (ceil(tree_len / 16), num_heads). Block: 128 threads (16 draft tokens/CTA).
// Sub-lane sl in 0..7 owns two float4 vectors: dims [sl*4..sl*4+3] and [32+sl*4..32+sl*4+3].
__global__ void spec_tree_verify_kernel(int prefix_len, int tree_len,
                                        span<const float> q_tree, span<const float> k_prefix,
                                        span<const float> v_prefix, span<const float> k_tree,
                                        span<const float> v_tree, span<const std::uint64_t> tree_mask,
                                        span<float> out_tree) {
    const int tid = static_cast<int>(threadIdx.x);
    const int sub_id = tid >> 3;  // 0..15 -> draft token slot within this CTA
    const int sl = tid & 7;       // 0..7 -> sub-lane owning dims [sl*4..+3] and [32+sl*4..+3]
    const int ti = static_cast<int>(blockIdx.x) * kTokensPerCta + sub_id;
    const int h = static_cast<int>(blockIdx.y);
    const bool active = (ti < tree_len);

    const float scale_log2e = kLog2E * 0.125f;  // log2(e) / sqrt(64)
    float4 q0{0.0f, 0.0f, 0.0f, 0.0f};
    float4 q1{0.0f, 0.0f, 0.0f, 0.0f};
    std::uint64_t mask = 0ull;
    if (active) {
        const float* q_row = &q_tree[(static_cast<std::size_t>(h) * tree_len + ti) * kD];
        q0 = ptx::ldg_nc_v4(q_row + sl * 4);
        q1 = ptx::ldg_nc_v4(q_row + 32 + sl * 4);
        mask = tree_mask[ti];
    }

    // Double-buffered 8-token KV tiles (8 KB total -> 4-8 CTAs/SM): cuts CTA barriers in half
    // and overlaps next-tile 128-bit DRAM loads with current-tile attention!
    __shared__ alignas(16) float k_sh[2][kTile][kD];
    __shared__ alignas(16) float v_sh[2][kTile][kD];

    float m_run = -1e20f;
    float l_run = 0.0f;
    float4 o0{0.0f, 0.0f, 0.0f, 0.0f};
    float4 o1{0.0f, 0.0f, 0.0f, 0.0f};

    const int load_t = tid >> 4;        // 0..7 (8 tokens)
    const int load_c = (tid & 15) * 4;  // 0, 4, ..., 60 (16 float4 chunks = 64 floats)

    const float* kp_base = &k_prefix[static_cast<std::size_t>(h) * prefix_len * kD];
    const float* vp_base = &v_prefix[static_cast<std::size_t>(h) * prefix_len * kD];

    // Phase 1A: Double-buffered full-tile fast path (1 __syncthreads() per 8 tokens, 0 branches!).
    const int num_full_tiles = prefix_len / kTile;
    const int full_end = num_full_tiles * kTile;
    if (num_full_tiles > 0) {
        *reinterpret_cast<float4*>(&k_sh[0][load_t][load_c]) =
            ptx::ldg_nc_v4(kp_base + static_cast<std::size_t>(load_t) * kD + load_c);
        *reinterpret_cast<float4*>(&v_sh[0][load_t][load_c]) =
            ptx::ldg_nc_v4(vp_base + static_cast<std::size_t>(load_t) * kD + load_c);
        __syncthreads();

        for (int tile = 0; tile < num_full_tiles; ++tile) {
            const int cur = tile & 1;
            const int nxt = cur ^ 1;

            // Prefetch next tile into disjoint shared buffer BEFORE computing current tile.
            float4 pk{}, pv{};
            const bool has_nxt = (tile + 1 < num_full_tiles);
            if (has_nxt) {
                const std::size_t nxt_off = static_cast<std::size_t>((tile + 1) * kTile + load_t) * kD + load_c;
                pk = ptx::ldg_nc_v4(kp_base + nxt_off);
                pv = ptx::ldg_nc_v4(vp_base + nxt_off);
            }

            float scores[kTile];
            float mt = -1e20f;
#pragma unroll
            for (int t = 0; t < kTile; ++t) {
                const float4 k0 = *reinterpret_cast<const float4*>(&k_sh[cur][t][sl * 4]);
                const float4 k1 = *reinterpret_cast<const float4*>(&k_sh[cur][t][32 + sl * 4]);
                float dot = fmaf(q0.x, k0.x, fmaf(q0.y, k0.y, fmaf(q0.z, k0.z, q0.w * k0.w)));
                dot = fmaf(q1.x, k1.x, fmaf(q1.y, k1.y, fmaf(q1.z, k1.z, fmaf(q1.w, k1.w, dot))));
                dot += __shfl_xor_sync(0xffffffffu, dot, 4);
                dot += __shfl_xor_sync(0xffffffffu, dot, 2);
                dot += __shfl_xor_sync(0xffffffffu, dot, 1);
                const float sc = dot * scale_log2e;
                scores[t] = sc;
                mt = fmaxf(mt, sc);
            }

            if (active) {
                const float m_new = fmaxf(m_run, mt);
                const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
                o0.x *= alpha; o0.y *= alpha; o0.z *= alpha; o0.w *= alpha;
                o1.x *= alpha; o1.y *= alpha; o1.z *= alpha; o1.w *= alpha;
                l_run *= alpha;
                m_run = m_new;

#pragma unroll
                for (int t = 0; t < kTile; ++t) {
                    const float w = ptx::ex2_approx(scores[t] - m_run);
                    const float4 v0 = *reinterpret_cast<const float4*>(&v_sh[cur][t][sl * 4]);
                    const float4 v1 = *reinterpret_cast<const float4*>(&v_sh[cur][t][32 + sl * 4]);
                    o0.x = fmaf(w, v0.x, o0.x);
                    o0.y = fmaf(w, v0.y, o0.y);
                    o0.z = fmaf(w, v0.z, o0.z);
                    o0.w = fmaf(w, v0.w, o0.w);
                    o1.x = fmaf(w, v1.x, o1.x);
                    o1.y = fmaf(w, v1.y, o1.y);
                    o1.z = fmaf(w, v1.z, o1.z);
                    o1.w = fmaf(w, v1.w, o1.w);
                    l_run += w;
                }
            }

            if (has_nxt) {
                *reinterpret_cast<float4*>(&k_sh[nxt][load_t][load_c]) = pk;
                *reinterpret_cast<float4*>(&v_sh[nxt][load_t][load_c]) = pv;
            }
            __syncthreads();
        }
    }

    // Phase 1B: Tail prefix tokens (if prefix_len is not a multiple of kTile).
    if (full_end < prefix_len) {
        const int rem = prefix_len - full_end;
        if (load_t < rem) {
            *reinterpret_cast<float4*>(&k_sh[0][load_t][load_c]) =
                ptx::ldg_nc_v4(kp_base + static_cast<std::size_t>(full_end + load_t) * kD + load_c);
            *reinterpret_cast<float4*>(&v_sh[0][load_t][load_c]) =
                ptx::ldg_nc_v4(vp_base + static_cast<std::size_t>(full_end + load_t) * kD + load_c);
        }
        __syncthreads();
        for (int t = 0; t < rem; ++t) {
            const float4 k0 = *reinterpret_cast<const float4*>(&k_sh[0][t][sl * 4]);
            const float4 k1 = *reinterpret_cast<const float4*>(&k_sh[0][t][32 + sl * 4]);
            float dot = fmaf(q0.x, k0.x, fmaf(q0.y, k0.y, fmaf(q0.z, k0.z, q0.w * k0.w)));
            dot = fmaf(q1.x, k1.x, fmaf(q1.y, k1.y, fmaf(q1.z, k1.z, fmaf(q1.w, k1.w, dot))));
            dot += __shfl_xor_sync(0xffffffffu, dot, 4);
            dot += __shfl_xor_sync(0xffffffffu, dot, 2);
            dot += __shfl_xor_sync(0xffffffffu, dot, 1);
            if (active) {
                const float sc = dot * scale_log2e;
                const float m_new = fmaxf(m_run, sc);
                const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
                const float w = ptx::ex2_approx(sc - m_new);
                const float4 v0 = *reinterpret_cast<const float4*>(&v_sh[0][t][sl * 4]);
                const float4 v1 = *reinterpret_cast<const float4*>(&v_sh[0][t][32 + sl * 4]);
                o0.x = fmaf(w, v0.x, o0.x * alpha);
                o0.y = fmaf(w, v0.y, o0.y * alpha);
                o0.z = fmaf(w, v0.z, o0.z * alpha);
                o0.w = fmaf(w, v0.w, o0.w * alpha);
                o1.x = fmaf(w, v1.x, o1.x * alpha);
                o1.y = fmaf(w, v1.y, o1.y * alpha);
                o1.z = fmaf(w, v1.z, o1.z * alpha);
                o1.w = fmaf(w, v1.w, o1.w * alpha);
                l_run = l_run * alpha + w;
                m_run = m_new;
            }
        }
        __syncthreads();
    }

    // Phase 2: Draft-tree KV tiled in shared memory + PTX bfe.u64 ancestor bitmask test.
    const float* kt_base = &k_tree[static_cast<std::size_t>(h) * tree_len * kD];
    const float* vt_base = &v_tree[static_cast<std::size_t>(h) * tree_len * kD];
    for (int t0 = 0; t0 < tree_len; t0 += kTile) {
        const int count = min(kTile, tree_len - t0);
        if (load_t < count) {
            *reinterpret_cast<float4*>(&k_sh[0][load_t][load_c]) =
                ptx::ldg_nc_v4(kt_base + static_cast<std::size_t>(t0 + load_t) * kD + load_c);
            *reinterpret_cast<float4*>(&v_sh[0][load_t][load_c]) =
                ptx::ldg_nc_v4(vt_base + static_cast<std::size_t>(t0 + load_t) * kD + load_c);
        }
        __syncthreads();

        for (int t = 0; t < count; ++t) {
            const bool attend = active && (bit_extract_u64(mask, static_cast<std::uint32_t>(t0 + t)) != 0u);
            if (__any_sync(0xffffffffu, attend)) {
                const float4 k0 = *reinterpret_cast<const float4*>(&k_sh[0][t][sl * 4]);
                const float4 k1 = *reinterpret_cast<const float4*>(&k_sh[0][t][32 + sl * 4]);
                float dot = fmaf(q0.x, k0.x, fmaf(q0.y, k0.y, fmaf(q0.z, k0.z, q0.w * k0.w)));
                dot = fmaf(q1.x, k1.x, fmaf(q1.y, k1.y, fmaf(q1.z, k1.z, fmaf(q1.w, k1.w, dot))));
                dot += __shfl_xor_sync(0xffffffffu, dot, 4);
                dot += __shfl_xor_sync(0xffffffffu, dot, 2);
                dot += __shfl_xor_sync(0xffffffffu, dot, 1);
                if (attend) {
                    const float sc = dot * scale_log2e;
                    const float m_new = fmaxf(m_run, sc);
                    const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
                    const float w = ptx::ex2_approx(sc - m_new);
                    const float4 v0 = *reinterpret_cast<const float4*>(&v_sh[0][t][sl * 4]);
                    const float4 v1 = *reinterpret_cast<const float4*>(&v_sh[0][t][32 + sl * 4]);
                    o0.x = fmaf(w, v0.x, o0.x * alpha);
                    o0.y = fmaf(w, v0.y, o0.y * alpha);
                    o0.z = fmaf(w, v0.z, o0.z * alpha);
                    o0.w = fmaf(w, v0.w, o0.w * alpha);
                    o1.x = fmaf(w, v1.x, o1.x * alpha);
                    o1.y = fmaf(w, v1.y, o1.y * alpha);
                    o1.z = fmaf(w, v1.z, o1.z * alpha);
                    o1.w = fmaf(w, v1.w, o1.w * alpha);
                    l_run = l_run * alpha + w;
                    m_run = m_new;
                }
            }
        }
        __syncthreads();
    }

    if (active) {
        const float inv_l = 1.0f / l_run;
        float* o_row = &out_tree[(static_cast<std::size_t>(h) * tree_len + ti) * kD];
        *reinterpret_cast<float4*>(o_row + sl * 4) =
            float4{o0.x * inv_l, o0.y * inv_l, o0.z * inv_l, o0.w * inv_l};
        *reinterpret_cast<float4*>(o_row + 32 + sl * 4) =
            float4{o1.x * inv_l, o1.y * inv_l, o1.z * inv_l, o1.w * inv_l};
    }
}

}  // namespace

void spec_tree_verify(cuda::stream_ref stream, int num_heads, int prefix_len, int tree_len, int head_dim,
                      span<const float> q_tree, span<const float> k_prefix, span<const float> v_prefix,
                      span<const float> k_tree, span<const float> v_tree,
                      span<const std::uint64_t> tree_mask, span<float> out_tree) {
    (void)head_dim;
    const int tree_blocks = (tree_len + kTokensPerCta - 1) / kTokensPerCta;
    const auto cfg = cuda::make_config(cuda::block_dims<kThreads>(), cuda::grid_dims(dim3(tree_blocks, num_heads)));
    cuda::launch(stream, cfg, spec_tree_verify_kernel, prefix_len, tree_len,
                 q_tree, k_prefix, v_prefix, k_tree, v_tree, tree_mask, out_tree);
}

}  // namespace w57
