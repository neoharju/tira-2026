// Kernels that the tests need. Your solution doesn't change this file.
#pragma once
#include <cstdint>
#include <cuda/stream>

namespace w45 {

// Compares your function to_e4m3 with the one of CUDA for a part of the 2^32 floats. `example` is one of the floats for which
// they are different.
struct Differences {
    std::uint32_t count = 0;
    float example = 0;
};
[[nodiscard]] Differences compare_e4m3(cuda::stream_ref stream, std::uint32_t first, std::uint64_t many);

// GPU smoke tests verifying that from_e4m3 and Layout functions compile and run in __device__ code.
[[nodiscard]] bool check_from_e4m3_on_gpu(cuda::stream_ref stream);
[[nodiscard]] bool check_layout_on_gpu(cuda::stream_ref stream);

}  // namespace w45
