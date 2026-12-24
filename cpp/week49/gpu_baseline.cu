// The simple versions for the GPU.
#include <cuda/algorithm>
#include <cuda/buffer>
#include <cuda/launch>
#include <utility>

#include "gpu_tasks.hpp"

namespace w49::baseline {

namespace {

using cuda::std::span;

__global__ void gate_kernel(span<const Amplitude> from, span<Amplitude> to, Gate gate) {
    const std::size_t i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= from.size()) return;
    const Matrix& m = gate.matrix;
    const std::size_t target = bit(gate.target);
    const Amplitude mine = from[i];
    if ((i & gate.controls) != gate.controls) to[i] = mine;
    else if (i & target) to[i] = m.c * from[i ^ target] + m.d * mine;
    else to[i] = m.a * mine + m.b * from[i ^ target];
}

}  // namespace

void apply(cuda::stream_ref stream, span<Amplitude> state, const Gate& gate) { baseline::run(stream, state, {gate}); }

void run(cuda::stream_ref stream, span<Amplitude> state, const Circuit& circuit) {
    auto second = cuda::make_device_buffer<Amplitude>(stream, stream.device(), state.size(), cuda::no_init);
    span<Amplitude> from = state, to = second;
    for (const Gate& gate : circuit) {
        cuda::launch(stream, cuda::distribute<256>(state.size()), gate_kernel, span<const Amplitude>(from), to, gate);
        std::swap(from, to);
    }
    if (from.data() != state.data()) cuda::copy_bytes(stream, from, state);
}

}  // namespace w49::baseline
