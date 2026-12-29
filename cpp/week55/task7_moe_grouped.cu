// Task 7: Contiguous MoE Grouped GEMM along M (DeepGEMM layout, single kernel launch for 8-64 experts).
// Tokens of all experts are packed contiguously along M in 16-row tiles; each CTA resolves its
// expert via O(log E) binary search over `offsets` and executes XOR-swizzled ldmatrix + mma.sync.
#include <cuda/launch>

#include "ptx_mma.hpp"
#include "tasks.hpp"

namespace w55 {

namespace {

constexpr int BM = 16, BN = 64, BK = 32;

__global__ void moe_grouped_gemm_kernel(int num_experts, int n, int k, const half* __restrict__ a,
                                        const half* __restrict__ b_all, const int* __restrict__ offsets,
                                        float* __restrict__ c) {
    __shared__ alignas(16) half sa[BM][BK];
    __shared__ alignas(16) half sb[BK][BN];

    const int bm = static_cast<int>(blockIdx.y) * BM;
    const int bn = static_cast<int>(blockIdx.x) * BN;

    // Warp-uniform binary search for expert_id such that offsets[e] <= bm < offsets[e + 1].
    // Automatically skips empty experts (offsets[e] == offsets[e + 1]).
    int lo = 0, hi = num_experts - 1;
    while (lo < hi) {
        const int mid = (lo + hi) >> 1;
        if (offsets[mid + 1] <= bm) lo = mid + 1;
        else hi = mid;
    }
    const int expert_id = lo;
    const half* __restrict__ b = b_all + static_cast<std::size_t>(expert_id) * static_cast<std::size_t>(k) *
                                             static_cast<std::size_t>(n);

    const int tid = static_cast<int>(threadIdx.x);
    const int warp = tid >> 5;
    const int lane = tid & 31;
    const int wn = warp * 16;  // 4 warps x 16 = 64 columns

    float acc[2][4] = {};

    for (int k0 = 0; k0 < k; k0 += BK) {
        // 128 threads load A (64 chunks of 8 halves) and B (256 chunks of 8 halves = 2 chunks/thread).
        if (tid < 64) {
            const int ar = tid >> 2;
            const int ac = tid & 3;
            const int ac_sw = xor_swizzle_chunk(ar, ac, 4);
            *reinterpret_cast<uint4*>(&sa[ar][ac_sw * 8]) =
                *reinterpret_cast<const uint4*>(&a[static_cast<std::size_t>(bm + ar) * k + k0 + ac * 8]);
        }
#pragma unroll
        for (int p = 0; p < 2; ++p) {
            const int idx = tid + p * 128;
            const int br = idx >> 3;
            const int bc = idx & 7;
            const int bc_sw = xor_swizzle_chunk(br, bc, 8);
            *reinterpret_cast<uint4*>(&sb[br][bc_sw * 8]) =
                *reinterpret_cast<const uint4*>(&b[static_cast<std::size_t>(k0 + br) * n + bn + bc * 8]);
        }
        __syncthreads();

#pragma unroll
        for (int ks = 0; ks < 2; ++ks) {
            std::uint32_t fa[4], fb[4];
            const int ar = lane & 15;
            const int ac = ks * 2 + (lane >> 4);
            ptx::ldmatrix_x4(fa, ptx::smem_u32(&sa[ar][xor_swizzle_chunk(ar, ac, 4) * 8]));

            const int kr = ks * 16 + (lane & 15);
            const int bc = (wn >> 3) + (lane >> 4);
            ptx::ldmatrix_x4_trans(fb, ptx::smem_u32(&sb[kr][xor_swizzle_chunk(kr, bc, 8) * 8]));

            const std::uint32_t b0[2] = {fb[0], fb[1]};
            const std::uint32_t b1[2] = {fb[2], fb[3]};
            ptx::mma_m16n8k16(acc[0], fa, b0);
            ptx::mma_m16n8k16(acc[1], fa, b1);
        }
        __syncthreads();
    }

#pragma unroll
    for (int ni = 0; ni < 2; ++ni) {
        const int r = bm + (lane >> 2);
        const int col = bn + wn + ni * 8 + (lane & 3) * 2;
        *reinterpret_cast<float2*>(&c[static_cast<std::size_t>(r) * n + col]) =
            float2{acc[ni][0], acc[ni][1]};
        *reinterpret_cast<float2*>(&c[static_cast<std::size_t>(r + 8) * n + col]) =
            float2{acc[ni][2], acc[ni][3]};
    }
}

}  // namespace

void moe_grouped_gemm(cuda::stream_ref stream, int num_experts, int total_m, int n, int k,
                      span<const half> a, span<const half> b, span<const int> offsets, span<float> c) {
    if (total_m == 0) return;
    const auto cfg = cuda::make_config(cuda::block_dims<128>(),
                                       cuda::grid_dims(dim3(n / BN, total_m / BM)));
    cuda::launch(stream, cfg, moe_grouped_gemm_kernel, num_experts, n, k, a.data(), b.data(),
                 offsets.data(), c.data());
}

}  // namespace w55
