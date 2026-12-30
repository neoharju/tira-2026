// Week 54: PTX, SASS & LLM Register Alchemy.
// All functions enqueue kernels on `stream` and operate on GPU device spans.
#pragma once
#include <cuda_fp16.h>

#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>

namespace w54 {

using cuda::std::span;

// Task 1: SASS spill forensics.
// For each row r in [0, rows), normalizes the 32-element row in[r, 0..31] to zero mean and unit
// variance (eps = 1e-5f) and projects it through weights (32 x 8 row-major) + bias (8) into out (rows x 8).
void no_spill_transform(cuda::stream_ref stream, int rows, span<const float> in, span<const float> weights,
                        span<const float> bias, span<float> out);

// Task 2: Explicit PTX cache policies (.ca pins a hot L1-resident lookup table, .cg/.L2::256B bypasses
// L1 for un-reused streaming inputs so they stop evicting the hot table, .cs evict-first streaming store).
// `scale` and `residual` have `C * n` elements in SoA layout [C, n] where n = out.size() and C >= 1.
// For each i in [0, n), reduces s = sum_{c=0}^{C-1} scale[c*n + i], r = sum_{c=0}^{C-1} residual[c*n + i],
// and accumulates 16 strided probes into `table` with step = (table.size() > 1021 ? 1021 : 1):
//   out[i] = r + s * sum_{t=0}^{15} table[(indices[i] + t * step) % table.size()].
void gather_stream_ptx(cuda::stream_ref stream, span<const float> table, span<const int> indices,
                       span<const float> scale, span<const float> residual, span<float> out);

// Task 3: Marlin INT4 -> FP16 register dequantizer in inline PTX (prmt.b32 + lop3.b32 + sub.f16x2, zero I2F).
// Each uint32_t in `packed` holds 8 unsigned 4-bit nibbles q0..q7 (low nibble first) representing (q - 8).
// Output element i is __hmul(__int2half_rn(q_i - 8), scales[i / group_size]).
// `out.size()` == 8 * packed.size(), and `group_size` is a multiple of 8.
void marlin_dequant_int4(cuda::stream_ref stream, span<const std::uint32_t> packed, span<const half> scales,
                         span<half> out, int group_size);

// Task 4: FlashAttention-4 software degree-3 minimax polynomial exp2 on FMA pipes (zero SFU) vs SFU ex2.approx.
// Pure FMA-pipe polynomial exp2 for exact ULP/accuracy testing.
void exp2_poly_fma(cuda::stream_ref stream, span<const float> in, span<float> out);
// Compute-bound dual-pipe (FMA minimax poly + SFU ex2.approx) throughput kernel running `iters` dependent/independent
// exp2 evaluations per element to saturate both FMA and SFU pipes simultaneously.
void exp2_dual_pipe(cuda::stream_ref stream, span<const float> in, span<float> out, int iters);

// Task 5: Vectorized 128-bit PTX loads/stores (ld.global.nc.v4.u32 / st.global.cs.v4.u32) with strength-reduced loop.
// out[i] = alpha * a[i] + beta * b[i]; n is a multiple of 4, 16-byte aligned.
void vec128_axpby(cuda::stream_ref stream, float alpha, span<const float> a, float beta, span<const float> b,
                  span<float> out);

// Task 6: redux.sync.add/max (sm_80+, butterfly fallback on sm_75) + match.any.sync warp aggregation.
// Computes per-warp (32-element) sum and max of `in`. in.size() is a multiple of 32.
void warp_reduce_sum_max(cuda::stream_ref stream, span<const int> in, span<int> out_sum, span<int> out_max);
// Aggregates vals[i] into bins[keys[i]] using match.any.sync.b32 warp coalescing before atomicAdd.
// Caller zeros `bins` beforehand.
void warp_match_aggregate(cuda::stream_ref stream, span<const int> keys, span<const int> vals, span<int> bins);

// Task 7: Uniform datapath (UR) friendly invariant-hoisted batched dot product.
// For each row r in [0, rows), computes out[r] = bias[r] + sum_{c=0}^{k-1} matrix[r * k + c] * weights[c].
// `matrix` is (rows x k) row-major, `k` is a multiple of 4.
void uniform_batched_dot(cuda::stream_ref stream, int rows, int k, span<const float> matrix,
                         span<const float> weights, span<const float> bias, span<float> out);

// Task 8: Lock-free MPMC GPU queue using PTX atom.acq_rel.gpu, ld.acquire.gpu, st.release.gpu & nanosleep.u32.
// Launches `num_producers` producer warps and `num_producers` consumer warps (1 warp per block, co-resident).
// Producers enqueue unique IDs 0..(total - 1) where total = num_producers * 32 * items_per_thread;
// consumers dequeue and store popped IDs into `out_consumed`. `ring_cap` must be a power of 2 >= 32.
void gpu_queue_roundtrip(cuda::stream_ref stream, int num_producers, int items_per_thread, int ring_cap,
                         span<std::uint32_t> out_consumed);

namespace baseline {

void spill_prone_transform(cuda::stream_ref stream, int rows, span<const float> in, span<const float> weights,
                           span<const float> bias, span<float> out);
void gather_stream(cuda::stream_ref stream, span<const float> table, span<const int> indices,
                   span<const float> scale, span<const float> residual, span<float> out);
void dequant_int4(cuda::stream_ref stream, span<const std::uint32_t> packed, span<const half> scales,
                  span<half> out, int group_size);
void exp2_sfu(cuda::stream_ref stream, span<const float> in, span<float> out);
void exp2_sfu_iter(cuda::stream_ref stream, span<const float> in, span<float> out, int iters);
void scalar_axpby(cuda::stream_ref stream, float alpha, span<const float> a, float beta, span<const float> b,
                  span<float> out);
void warp_reduce_sum_max(cuda::stream_ref stream, span<const int> in, span<int> out_sum, span<int> out_max);
void naive_aggregate(cuda::stream_ref stream, span<const int> keys, span<const int> vals, span<int> bins);
void divergent_batched_dot(cuda::stream_ref stream, int rows, int k, span<const float> matrix,
                           span<const float> weights, span<const float> bias, span<float> out);
void naive_queue_roundtrip(cuda::stream_ref stream, int num_producers, int items_per_thread, int ring_cap,
                           span<std::uint32_t> out_consumed);

}  // namespace baseline

}  // namespace w54
