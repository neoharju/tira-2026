// Baselines for Week 54 tasks (naive / compiler-default implementations for benchmarking).
#include <cuda/buffer>
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54::baseline {

namespace {

// Task 1 baseline: caches all 32 row elements in a thread-local array across non-unrolled loops
// under __launch_bounds__(256, 4), forcing ptxas to place `buf[32]` in local memory (STL/LDL spills).
__global__ __launch_bounds__(256, 4) void spill_prone_kernel(int rows, span<const float> in,
                                                             span<const float> weights,
                                                             span<const float> bias,
                                                             span<float> out) {
    const int r = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (r >= rows) return;

    float buf[32];
    float sum = 0.0f;
#pragma unroll 1
    for (int j = 0; j < 32; ++j) {
        const float v = in[r * 32 + j];
        buf[j] = v;
        sum += v;
    }
    const float mean = sum * (1.0f / 32.0f);
    float var = 0.0f;
#pragma unroll 1
    for (int j = 0; j < 32; ++j) {
        const float d = buf[j] - mean;
        buf[j] = d;
        var += d * d;
    }
    const float inv_std = rsqrtf(var * (1.0f / 32.0f) + 1e-5f);

    float acc[8];
    for (int c = 0; c < 8; ++c) acc[c] = bias[c];
#pragma unroll 1
    for (int j = 0; j < 32; ++j) {
        const float x = buf[j] * inv_std;
        for (int c = 0; c < 8; ++c) acc[c] = fmaf(x, weights[j * 8 + c], acc[c]);
    }
    for (int c = 0; c < 8; ++c) out[r * 8 + c] = acc[c];
}

// Task 2 baseline: default .ca loads/stores polluting L1 on scattered gathers and streaming stores.
__global__ void gather_stream_kernel(span<const float> table, span<const int> indices,
                                     span<const float> scale, span<const float> residual,
                                     span<float> out) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= static_cast<int>(out.size())) return;
    out[i] = table[indices[i]] * scale[i] + residual[i];
}

// Task 3 baseline: scalar nibble extraction + hardware I2F conversion per element.
__global__ void dequant_int4_kernel(span<const std::uint32_t> packed, span<const half> scales,
                                    span<half> out, int group_size) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= static_cast<int>(packed.size())) return;
    const std::uint32_t w = packed[idx];
    const int base = idx * 8;
    const half s = scales[base / group_size];
#pragma unroll
    for (int k = 0; k < 8; ++k) {
        const int q = static_cast<int>((w >> (4 * k)) & 0xFu) - 8;
        out[base + k] = __hmul(__int2half_rn(q), s);
    }
}

// Task 4 baselines: pure SFU ex2.approx.ftz.f32.
__global__ void exp2_sfu_kernel(span<const float> in, span<float> out) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= static_cast<int>(in.size())) return;
    out[i] = ptx::exp2_sfu(in[i]);
}

__global__ void exp2_sfu_iter_kernel(span<const float> in, span<float> out, int iters) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= static_cast<int>(in.size())) return;
    const float x = in[i];
    float acc0 = 0.0f, acc1 = 0.0f, acc2 = 0.0f, acc3 = 0.0f;
    for (int k = 0; k < iters; ++k) {
        const float shift = static_cast<float>(k & 7) * 0.125f;
        acc0 += ptx::exp2_sfu(x - shift);
        acc1 += ptx::exp2_sfu(x - shift - 0.25f);
        acc2 += ptx::exp2_sfu(x - shift - 0.50f);
        acc3 += ptx::exp2_sfu(x - shift - 0.75f);
    }
    out[i] = (acc0 + acc1) + (acc2 + acc3);
}

// Task 5 baseline: scalar 32-bit loads/stores with per-element 64-bit indexing.
__global__ void scalar_axpby_kernel(float alpha, span<const float> a, float beta, span<const float> b,
                                    span<float> out) {
    const std::size_t n = out.size();
    for (std::size_t i = static_cast<std::size_t>(blockIdx.x) * blockDim.x + threadIdx.x; i < n;
         i += static_cast<std::size_t>(gridDim.x) * blockDim.x) {
        out[i] = alpha * a[i] + beta * b[i];
    }
}

// Task 6 baselines: 5-step shuffle butterfly + uncoalesced per-thread atomicAdd.
__global__ void butterfly_reduce_kernel(span<const int> in, span<int> out_sum, span<int> out_max) {
    const int tid = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (tid >= static_cast<int>(in.size())) return;
    int s = in[tid];
    int m = s;
#pragma unroll
    for (int off = 16; off > 0; off >>= 1) {
        s += __shfl_xor_sync(0xffffffffu, s, off);
        const int mo = __shfl_xor_sync(0xffffffffu, m, off);
        m = (mo > m) ? mo : m;
    }
    if ((tid & 31) == 0) {
        out_sum[tid >> 5] = s;
        out_max[tid >> 5] = m;
    }
}

__global__ void naive_aggregate_kernel(span<const int> keys, span<const int> vals, span<int> bins) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i >= static_cast<int>(keys.size())) return;
    atomicAdd(&bins[keys[i]], vals[i]);
}

// Task 7 baseline: per-thread divergent index arithmetic inside the inner loop preventing UR hoisting.
__global__ void divergent_batched_dot_kernel(int rows, int k, span<const float> matrix,
                                             span<const float> weights, span<const float> bias,
                                             span<float> out) {
    const int r = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (r >= rows) return;
    float acc = bias[r];
    const std::size_t base = static_cast<std::size_t>(r) * static_cast<std::size_t>(k);
    for (int c = 0; c < k; ++c) {
        acc = fmaf(matrix[base + static_cast<std::size_t>(c)], weights[c], acc);
    }
    out[r] = acc;
}

// Task 8 baseline: Vyukov ring using volatile + heavy __threadfence() + tight spin (no nanosleep).
struct NaiveSlot {
    std::uint32_t seq;
    std::uint32_t payload;
};

__global__ void naive_init_ring(NaiveSlot* ring, int cap, std::uint32_t* head, std::uint32_t* tail) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i < cap) {
        ring[i].seq = static_cast<std::uint32_t>(i);
        ring[i].payload = 0;
    }
    if (i == 0) {
        *head = 0;
        *tail = 0;
    }
}

__global__ void naive_queue_kernel(NaiveSlot* ring, std::uint32_t mask, std::uint32_t cap,
                                   std::uint32_t* head, std::uint32_t* tail, int num_producers,
                                   int items_per_thread, span<std::uint32_t> out_consumed) {
    const int bid = static_cast<int>(blockIdx.x);
    const int lane = static_cast<int>(threadIdx.x);
    if (bid < num_producers) {
        const std::uint32_t tid_base = static_cast<std::uint32_t>((bid * 32 + lane) * items_per_thread);
        for (int it = 0; it < items_per_thread; ++it) {
            const std::uint32_t val = tid_base + static_cast<std::uint32_t>(it);
            const std::uint32_t pos = atomicAdd(head, 1u);
            volatile std::uint32_t* seq_ptr = &ring[pos & mask].seq;
            while (*seq_ptr != pos) {
                __threadfence();
            }
            ring[pos & mask].payload = val;
            __threadfence();
            *seq_ptr = pos + 1u;
            __threadfence();
        }
    } else {
        for (int it = 0; it < items_per_thread; ++it) {
            const std::uint32_t pos = atomicAdd(tail, 1u);
            volatile std::uint32_t* seq_ptr = &ring[pos & mask].seq;
            while (*seq_ptr != pos + 1u) {
                __threadfence();
            }
            __threadfence();
            const std::uint32_t val = ring[pos & mask].payload;
            __threadfence();
            *seq_ptr = pos + cap;
            __threadfence();
            out_consumed[pos] = val;
        }
    }
}

}  // namespace

void spill_prone_transform(cuda::stream_ref stream, int rows, span<const float> in, span<const float> weights,
                           span<const float> bias, span<float> out) {
    cuda::launch(stream, cuda::distribute<256>(rows), spill_prone_kernel, rows, in, weights, bias, out);
}

void gather_stream(cuda::stream_ref stream, span<const float> table, span<const int> indices,
                   span<const float> scale, span<const float> residual, span<float> out) {
    cuda::launch(stream, cuda::distribute<256>(out.size()), gather_stream_kernel, table, indices, scale,
                 residual, out);
}

void dequant_int4(cuda::stream_ref stream, span<const std::uint32_t> packed, span<const half> scales,
                  span<half> out, int group_size) {
    cuda::launch(stream, cuda::distribute<256>(packed.size()), dequant_int4_kernel, packed, scales, out,
                 group_size);
}

void exp2_sfu(cuda::stream_ref stream, span<const float> in, span<float> out) {
    cuda::launch(stream, cuda::distribute<256>(in.size()), exp2_sfu_kernel, in, out);
}

void exp2_sfu_iter(cuda::stream_ref stream, span<const float> in, span<float> out, int iters) {
    cuda::launch(stream, cuda::distribute<256>(in.size()), exp2_sfu_iter_kernel, in, out, iters);
}

void scalar_axpby(cuda::stream_ref stream, float alpha, span<const float> a, float beta, span<const float> b,
                  span<float> out) {
    const int blocks = static_cast<int>(std::min<std::size_t>((out.size() + 255) / 256, 2048));
    cuda::launch(stream, cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(blocks)),
                 scalar_axpby_kernel, alpha, a, beta, b, out);
}

void warp_reduce_sum_max(cuda::stream_ref stream, span<const int> in, span<int> out_sum, span<int> out_max) {
    cuda::launch(stream, cuda::distribute<256>(in.size()), butterfly_reduce_kernel, in, out_sum, out_max);
}

void naive_aggregate(cuda::stream_ref stream, span<const int> keys, span<const int> vals, span<int> bins) {
    cuda::launch(stream, cuda::distribute<256>(keys.size()), naive_aggregate_kernel, keys, vals, bins);
}

void divergent_batched_dot(cuda::stream_ref stream, int rows, int k, span<const float> matrix,
                           span<const float> weights, span<const float> bias, span<float> out) {
    cuda::launch(stream, cuda::distribute<256>(rows), divergent_batched_dot_kernel, rows, k, matrix, weights,
                 bias, out);
}

void naive_queue_roundtrip(cuda::stream_ref stream, int num_producers, int items_per_thread, int ring_cap,
                           span<std::uint32_t> out_consumed) {
    auto ring = cuda::make_device_buffer<NaiveSlot>(stream, stream.device(), static_cast<std::size_t>(ring_cap),
                                                    cuda::no_init);
    auto counters = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), 2, cuda::no_init);
    cuda::launch(stream, cuda::distribute<256>(ring_cap), naive_init_ring, ring.data(), ring_cap,
                 counters.data(), counters.data() + 1);
    const auto cfg = cuda::make_config(cuda::block_dims<32>(), cuda::grid_dims(2 * num_producers));
    cuda::launch(stream, cfg, naive_queue_kernel, ring.data(), static_cast<std::uint32_t>(ring_cap - 1),
                 static_cast<std::uint32_t>(ring_cap), counters.data(), counters.data() + 1, num_producers,
                 items_per_thread, out_consumed);
    stream.sync();
}

}  // namespace w54::baseline
