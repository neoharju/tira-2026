// Task 8 (Blackwell sm_100a fatbin): Programmatic Dependent Launch (PDL).
// Producer executes RMSNorm and triggers griddepcontrol.launch_dependents (PREEXIT in SASS)
// before epilogue telemetry; Consumer overlaps independent weight tile (W^T) HBM->SMEM prefetch
// with the upstream RMSNorm epilogue BEFORE executing griddepcontrol.wait (ACQBULK in SASS)
// right ahead of loading the upstream `norm_in` activations!
#include <cstdint>

extern "C" __global__ void b300_pdl_rmsnorm_producer(const float* __restrict__ x,
                                                     const float* __restrict__ gamma,
                                                     float* __restrict__ norm_out,
                                                     float* __restrict__ row_inv_rms,
                                                     int d, float eps) {
    const int row = static_cast<int>(blockIdx.x);
    const int tid = static_cast<int>(threadIdx.x);
    const float* x_row = x + static_cast<std::size_t>(row) * d;
    float* out_row = norm_out + static_cast<std::size_t>(row) * d;

    float sum_sq = 0.0f;
    for (int col = tid; col < d; col += static_cast<int>(blockDim.x)) {
        const float v = x_row[col];
        sum_sq = fmaf(v, v, sum_sq);
    }

    for (int off = 16; off > 0; off >>= 1) {
        sum_sq += __shfl_xor_sync(0xffffffffu, sum_sq, off);
    }
    __shared__ float warp_sums[8];
    if ((tid & 31) == 0) warp_sums[tid >> 5] = sum_sq;
    __syncthreads();

    float total = 0.0f;
    if (tid == 0) {
        const int num_warps = static_cast<int>(blockDim.x) >> 5;
        for (int w = 0; w < num_warps; ++w) total += warp_sums[w];
        float inv_rms;
        asm("rsqrt.approx.ftz.f32 %0, %1;" : "=f"(inv_rms) : "f"(total / static_cast<float>(d) + eps));
        warp_sums[0] = inv_rms;
    }
    __syncthreads();

    const float inv_rms = warp_sums[0];
    for (int col = tid; col < d; col += static_cast<int>(blockDim.x)) {
        out_row[col] = x_row[col] * inv_rms * gamma[col];
    }

    // Signal the Blackwell grid scheduler to launch the dependent GEMM grid immediately,
    // overlapping its weight-tile prefetch with our remaining epilogue bookkeeping.
    asm volatile("griddepcontrol.launch_dependents;" ::: "memory");

    if (tid == 0 && row_inv_rms != nullptr) {
        row_inv_rms[row] = inv_rms;
    }
}

extern "C" __global__ void b300_pdl_gemm_consumer(const float* __restrict__ norm_in,
                                                  const float* __restrict__ w_t,
                                                  float* __restrict__ out,
                                                  int m, int n, int k) {
    constexpr int T = 16;
    __shared__ float a_tile[T][T + 1];
    __shared__ float b_tile[T][T + 1];

    const int tx = static_cast<int>(threadIdx.x);
    const int ty = static_cast<int>(threadIdx.y);
    const int row = static_cast<int>(blockIdx.y) * T + ty;
    const int col = static_cast<int>(blockIdx.x) * T + tx;

    // Independent prologue work: prefetch the FIRST weight tile W^T[col, 0..15] from HBM into
    // shared memory concurrently while the upstream RMSNorm producer finishes draining its epilogue!
    b_tile[ty][tx] = (col < n && ty < k) ? w_t[static_cast<std::size_t>(col) * k + ty] : 0.0f;

    // Enforce global-memory visibility of the upstream RMSNorm producer right before first norm_in read.
    asm volatile("griddepcontrol.wait;" ::: "memory");

    float acc = 0.0f;
    for (int k0 = 0; k0 < k; k0 += T) {
        a_tile[ty][tx] = (row < m && k0 + tx < k) ? norm_in[static_cast<std::size_t>(row) * k + k0 + tx] : 0.0f;
        if (k0 > 0) {
            b_tile[ty][tx] = (col < n && k0 + ty < k) ? w_t[static_cast<std::size_t>(col) * k + k0 + ty] : 0.0f;
        }
        __syncthreads();
#pragma unroll
        for (int e = 0; e < T; ++e) {
            acc = fmaf(a_tile[ty][e], b_tile[e][tx], acc);
        }
        __syncthreads();
    }

    if (row < m && col < n) {
        out[static_cast<std::size_t>(row) * n + col] = acc;
    }
}
