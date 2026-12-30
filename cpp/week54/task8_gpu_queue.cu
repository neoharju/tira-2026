// Task 8: Lock-free warp-coalesced MPMC GPU queue using PTX atom.relaxed.gpu.global,
// ld.relaxed.gpu.global, ld.acquire.gpu.global, st.release.gpu.global, and nanosleep.u32
// adaptive backoff (128-byte cache-line-aligned Vyukov sequence-numbered ring buffer).
#include <cuda/buffer>
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

// Each ring slot holds one 32-lane warp batch (128 bytes = 1 full cache line) with `seq`
// isolated on its own 128-byte cache line so producers and consumers never false-share.
struct alignas(128) WarpChunk {
    std::uint32_t seq;
    std::uint32_t pad[31];
    std::uint32_t payload[32];
};

__global__ void init_ring_kernel(WarpChunk* ring, int num_chunks, std::uint32_t* head, std::uint32_t* tail) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i < num_chunks) {
        ring[i].seq = static_cast<std::uint32_t>(i);
    }
    if (i == 0) {
        *head = 0u;
        *tail = 0u;
    }
}

__global__ void ptx_queue_kernel(WarpChunk* __restrict__ ring, std::uint32_t chunk_mask,
                                 std::uint32_t num_chunks, std::uint32_t* __restrict__ head,
                                 std::uint32_t* __restrict__ tail, int num_producers,
                                 int items_per_thread, std::uint32_t* __restrict__ out_consumed) {
    const int bid = static_cast<int>(blockIdx.x);
    const int lane = static_cast<int>(threadIdx.x);

    if (bid < num_producers) {
        const std::uint32_t tid_base = static_cast<std::uint32_t>((bid * 32 + lane) * items_per_thread);
        for (int it = 0; it < items_per_thread; ++it) {
            const std::uint32_t val = tid_base + static_cast<std::uint32_t>(it);
            std::uint32_t ticket = 0u;
            if (lane == 0) {
                // Warp-coalesced relaxed ticket claim: 32x less L2 atomic traffic, zero MEMBAR.
                ticket = ptx::atom_relaxed_add_gpu_u32(head, 1u);
                WarpChunk* chunk = &ring[ticket & chunk_mask];

                // Poll with ld.relaxed.gpu.global (zero CCTL.IVALL inside spin loop); engage
                // nanosleep backoff only under prolonged contention so fast L2 handoffs stay ~40 ns.
                int spins = 0;
                std::uint32_t backoff = 16u;
                while (ptx::ld_relaxed_gpu_u32(&chunk->seq) != ticket) {
                    if (++spins > 64) {
                        ptx::nanosleep_u32(backoff);
                        backoff = (backoff < 64u) ? (backoff << 1) : 64u;
                    }
                }
                // One acquire load orders prior consumer reads before we overwrite chunk->payload.
                (void)ptx::ld_acquire_gpu_u32(&chunk->seq);
            }
            // Formal PTX MCM causality: 1-warp CTA bar.sync propagates lane 0's acquire to all 32 lanes.
            __syncthreads();
            ticket = __shfl_sync(0xffffffffu, ticket, 0);
            WarpChunk* chunk = &ring[ticket & chunk_mask];
            chunk->payload[lane] = val;
            // Formal PTX MCM causality: bar.sync orders all 32 lanes' payload stores before lane 0's st.release.gpu.
            __syncthreads();
            if (lane == 0) {
                ptx::st_release_gpu_u32(&chunk->seq, ticket + 1u);
            }
        }
    } else {
        for (int it = 0; it < items_per_thread; ++it) {
            std::uint32_t ticket = 0u;
            if (lane == 0) {
                ticket = ptx::atom_relaxed_add_gpu_u32(tail, 1u);
                WarpChunk* chunk = &ring[ticket & chunk_mask];

                int spins = 0;
                std::uint32_t backoff = 16u;
                while (ptx::ld_relaxed_gpu_u32(&chunk->seq) != ticket + 1u) {
                    if (++spins > 64) {
                        ptx::nanosleep_u32(backoff);
                        backoff = (backoff < 64u) ? (backoff << 1) : 64u;
                    }
                }
                (void)ptx::ld_acquire_gpu_u32(&chunk->seq);
            }
            __syncthreads();
            ticket = __shfl_sync(0xffffffffu, ticket, 0);
            WarpChunk* chunk = &ring[ticket & chunk_mask];
            // Read payload via .cg (L2-coherent bypass L1) across all 32 lanes in one 128B transaction.
            const std::uint32_t val = ptx::ld_global_cg_u32(&chunk->payload[lane]);
            __syncthreads();
            if (lane == 0) {
                ptx::st_release_gpu_u32(&chunk->seq, ticket + num_chunks);
            }
            out_consumed[ticket * 32u + static_cast<std::uint32_t>(lane)] = val;
        }
    }
}

}  // namespace

void gpu_queue_roundtrip(cuda::stream_ref stream, int num_producers, int items_per_thread, int ring_cap,
                         span<std::uint32_t> out_consumed) {
    const int num_chunks = ring_cap >> 5;
    auto ring = cuda::make_device_buffer<WarpChunk>(stream, stream.device(),
                                                    static_cast<std::size_t>(num_chunks), cuda::no_init);
    auto counters = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), 2, cuda::no_init);
    cuda::launch(stream, cuda::distribute<256>(num_chunks), init_ring_kernel, ring.data(), num_chunks,
                 counters.data(), counters.data() + 1);
    const auto cfg = cuda::make_config(cuda::block_dims<32>(), cuda::grid_dims(2 * num_producers));
    cuda::launch(stream, cfg, ptx_queue_kernel, ring.data(), static_cast<std::uint32_t>(num_chunks - 1),
                 static_cast<std::uint32_t>(num_chunks), counters.data(), counters.data() + 1, num_producers,
                 items_per_thread, out_consumed.data());
    stream.sync();
}

}  // namespace w54
