// Task 5: Speculative decoding tree-attention verification kernel.
// Verifies up to 64 speculative draft tokens in one parallel forward pass using a 64-bit
// ancestor bitmask tested in PTX registers (bfe.u64) + tiled shared-memory prefix KV + online softmax.
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kD = 64;
constexpr int kPrefixTile = 32;
constexpr float kLog2E = 1.4426950408889634074f;

__device__ __forceinline__ std::uint32_t bit_extract_u64(std::uint64_t mask, std::uint32_t pos) {
    std::uint64_t bit;
    asm("bfe.u64 %0, %1, %2, 1;" : "=l"(bit) : "l"(mask), "r"(pos));
    return static_cast<std::uint32_t>(bit);
}

// Grid: (tree_len, num_heads). Block: 64 threads (1 thread per head_dim element d in 0..63).
// Two warps collaborate on Q.K dot products via warp shuffle + 2-entry shared reduction,
// and each thread holds its own O[d] accumulator in a register across both prefix and draft tree.
__global__ void spec_tree_verify_kernel(int prefix_len, int tree_len,
                                        span<const float> q_tree, span<const float> k_prefix,
                                        span<const float> v_prefix, span<const float> k_tree,
                                        span<const float> v_tree, span<const std::uint64_t> tree_mask,
                                        span<float> out_tree) {
    const int ti = static_cast<int>(blockIdx.x);
    const int h = static_cast<int>(blockIdx.y);
    const int tid = static_cast<int>(threadIdx.x);  // 0..63
    const int lane = tid & 31;
    const int warp = tid >> 5;  // 0 or 1

    const float scale_log2e = kLog2E * 0.125f;  // log2(e) / sqrt(64)
    const float q_val = q_tree[(static_cast<std::size_t>(h) * tree_len + ti) * kD + tid];
    const std::uint64_t mask = tree_mask[ti];

    __shared__ float k_sh[kPrefixTile][kD];
    __shared__ float v_sh[kPrefixTile][kD];
    __shared__ float warp_dot[2];

    float m_run = -1e20f;
    float l_run = 0.0f;
    float o_val = 0.0f;

    const float* kp_base = &k_prefix[static_cast<std::size_t>(h) * prefix_len * kD];
    const float* vp_base = &v_prefix[static_cast<std::size_t>(h) * prefix_len * kD];

    // Phase 1: Attend to the shared KV prefix in tiles of 32 tokens.
    for (int p0 = 0; p0 < prefix_len; p0 += kPrefixTile) {
        const int count = min(kPrefixTile, prefix_len - p0);
        for (int t = 0; t < count; ++t) {
            k_sh[t][tid] = kp_base[static_cast<std::size_t>(p0 + t) * kD + tid];
            v_sh[t][tid] = vp_base[static_cast<std::size_t>(p0 + t) * kD + tid];
        }
        __syncthreads();

        for (int t = 0; t < count; ++t) {
            float dot = q_val * k_sh[t][tid];
#pragma unroll
            for (int off = 16; off > 0; off >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, off);
            if (lane == 0) warp_dot[warp] = dot;
            __syncthreads();
            const float score = (warp_dot[0] + warp_dot[1]) * scale_log2e;
            __syncthreads();
            const float m_new = fmaxf(m_run, score);
            const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
            const float w = ptx::ex2_approx(score - m_new);
            o_val = fmaf(w, v_sh[t][tid], o_val * alpha);
            l_run = l_run * alpha + w;
            m_run = m_new;
        }
        __syncthreads();
    }

    // Phase 2: Attend to draft tree tokens gated by the 64-bit ancestor bitmask in registers.
    const float* kt_base = &k_tree[static_cast<std::size_t>(h) * tree_len * kD];
    const float* vt_base = &v_tree[static_cast<std::size_t>(h) * tree_len * kD];
    for (int j = 0; j < tree_len; ++j) {
        // Uniform across all 64 threads in the CTA: zero warp divergence!
        if (bit_extract_u64(mask, static_cast<std::uint32_t>(j)) == 0u) continue;
        const float k_val = kt_base[static_cast<std::size_t>(j) * kD + tid];
        const float v_val = vt_base[static_cast<std::size_t>(j) * kD + tid];
        float dot = q_val * k_val;
#pragma unroll
        for (int off = 16; off > 0; off >>= 1) dot += __shfl_xor_sync(0xffffffffu, dot, off);
        if (lane == 0) warp_dot[warp] = dot;
        __syncthreads();
        const float score = (warp_dot[0] + warp_dot[1]) * scale_log2e;
        __syncthreads();
        const float m_new = fmaxf(m_run, score);
        const float alpha = (m_run > -1e19f) ? ptx::ex2_approx(m_run - m_new) : 0.0f;
        const float w = ptx::ex2_approx(score - m_new);
        o_val = fmaf(w, v_val, o_val * alpha);
        l_run = l_run * alpha + w;
        m_run = m_new;
    }

    out_tree[(static_cast<std::size_t>(h) * tree_len + ti) * kD + tid] = o_val / l_run;
}

}  // namespace

void spec_tree_verify(cuda::stream_ref stream, int num_heads, int prefix_len, int tree_len, int head_dim,
                      span<const float> q_tree, span<const float> k_prefix, span<const float> v_prefix,
                      span<const float> k_tree, span<const float> v_tree,
                      span<const std::uint64_t> tree_mask, span<float> out_tree) {
    (void)head_dim;
    const auto cfg = cuda::make_config(cuda::block_dims<kD>(), cuda::grid_dims(dim3(tree_len, num_heads)));
    cuda::launch(stream, cfg, spec_tree_verify_kernel, prefix_len, tree_len,
                 q_tree, k_prefix, v_prefix, k_tree, v_tree, tree_mask, out_tree);
}

}  // namespace w57
