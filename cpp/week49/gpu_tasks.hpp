// Week 49, task 5: a state in the memory of the GPU. You write the two functions in task5_gpu.cu. The tests are in test_gpu.cpp and the speed
// goals in bench_gpu.cpp.
//
// Both functions start kernels on the stream, and the state is in the memory of the GPU. A function doesn't have to wait for its last kernel:
// the caller does this. A state has at least one qubit, it begins at an address that's a multiple of 128, and all gates fit to it.
#pragma once
#include <cuda/std/span>
#include <cuda/stream>

#include "state.hpp"

namespace w49 {

// Changes the state with one gate, without a second array.
void apply(cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Gate& gate);

// Changes the state with all gates of the circuit, with as few passes over the memory of the GPU as possible.
void run(cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Circuit& circuit);

// Simple versions for comparison (gpu_baseline.cu). There's one thread for each amplitude, and the new values go into a second array.
namespace baseline {
void apply(cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Gate& gate);
void run(cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Circuit& circuit);
}  // namespace baseline

}  // namespace w49
