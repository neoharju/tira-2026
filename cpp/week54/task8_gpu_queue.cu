// Task 8: Lock-free MPMC GPU queue using PTX atom.acq_rel.gpu, ld.acquire.gpu, st.release.gpu,
// and nanosleep.u32 exponential backoff (Vyukov bounded sequence-numbered ring buffer).
#include <cuda/buffer>
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

struct alignas(8) Slot {
    std::uint32_t seq;
    std::uint32_t payload;
};

__global__ void init_ring_kernel(Slot* ring, int cap, std::uint32_t* head, std::uint32_t* tail) {
    const int i = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (i < cap) {
        ring[i].seq = static_cast<std::uint32_t>(i);
        ring[i].payload = 0u;
    }
    if (i == 0) {
        *head = 0u;
        *tail = 0u;
    }
}

__global__ void ptx_queue_kernel(Slot* __restrict__ ring, std::uint32_t mask, std::uint32_t cap,
                                 std::uint32_t* __restrict__ head, std::uint32_t* __restrict__ tail,
                                 int num_producers, int items_per_thread,
                                 std::uint32_t* __restrict__ out_consumed) {
    const int bid = static_cast<int>(blockIdx.x);
    const int lane = static_cast<int>(threadIdx.x);

    if (bid < num_producers) {
        const std::uint32_t tid_base = static_cast<std::uint32_t>((bid * 32 + lane) * items_per_thread);
        for (int it = 0; it < items_per_thread; ++it) {
            const std::uint32_t val = tid_base + static_cast<std::uint32_t>(it);
            const std::uint32_t pos = ptx::atom_acq_rel_add_gpu_u32(head, 1u);
            Slot* slot = &ring[pos & mask];

            std::uint32_t backoff = 16u;
            while (ptx::ld_acquire_gpu_u32(&slot->seq) != pos) {
                ptx::nanosleep_u32(backoff);
                backoff = (backoff < 64u) ? (backoff << 1) : 64u;
            }
            slot->payload = val;
            ptx::st_release_gpu_u32(&slot->seq, pos + 1u);
        }
    } else {
        for (int it = 0; it < items_per_thread; ++it) {
            const std::uint32_t pos = ptx::atom_acq_rel_add_gpu_u32(tail, 1u);
            Slot* slot = &ring[pos & mask];

            std::uint32_t backoff = 16u;
            while (ptx::ld_acquire_gpu_u32(&slot->seq) != pos + 1u) {
                ptx::nanosleep_u32(backoff);
                backoff = (backoff < 64u) ? (backoff << 1) : 64u;
            }
            const std::uint32_t val = slot->payload;
            ptx::st_release_gpu_u32(&slot->seq, pos + cap);
            out_consumed[pos] = val;
        }
    }
}

}  // namespace

void gpu_queue_roundtrip(cuda::stream_ref stream, int num_producers, int items_per_thread, int ring_cap,
                         span<std::uint32_t> out_consumed) {
    auto ring = cuda::make_device_buffer<Slot>(stream, stream.device(), static_cast<std::size_t>(ring_cap),
                                               cuda::no_init);
    auto counters = cuda::make_device_buffer<std::uint32_t>(stream, stream.device(), 2, cuda::no_init);
    cuda::launch(stream, cuda::distribute<256>(ring_cap), init_ring_kernel, ring.data(), ring_cap,
                 counters.data(), counters.data() + 1);
    const auto cfg = cuda::make_config(cuda::block_dims<32>(), cuda::grid_dims(2 * num_producers));
    cuda::launch(stream, cfg, ptx_queue_kernel, ring.data(), static_cast<std::uint32_t>(ring_cap - 1),
                 static_cast<std::uint32_t>(ring_cap), counters.data(), counters.data() + 1, num_producers,
                 items_per_thread, out_consumed.data());
    stream.sync();
}

}  // namespace w54
