// Task 5: gates and circuits on the GPU. The simple version has one thread for each amplitude, and each gate needs a second array and a pass
// over the whole memory.
#include <cuda/launch>

#include "gpu_tasks.hpp"
#include "groups.hpp"

namespace w49 {

using cuda::std::span;

void apply(cuda::stream_ref stream, span<Amplitude> state, const Gate& gate) { baseline::apply(stream, state, gate); }

void run(cuda::stream_ref stream, span<Amplitude> state, const Circuit& circuit) { baseline::run(stream, state, circuit); }

}  // namespace w49
