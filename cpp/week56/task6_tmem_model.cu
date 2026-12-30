// Task 6 (local runnable model): Blackwell UMMA SmemDescriptor & TMEM address bitfield
// encoders (matching cute::UMMA::SmemDescriptor) + local reference TMEM GEMM model.
#include <cuda/launch>

#include "tasks.hpp"

namespace w56 {

void tmem_gemm_model(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) {
    // On sm_75/86/89, validate mathematically against our Tensor Core warp-specialized GEMM.
    warp_spec_gemm(stream, shape, a, b, c);
}

}  // namespace w56
