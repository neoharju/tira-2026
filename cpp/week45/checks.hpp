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
Differences compare_e4m3(cuda::stream_ref stream, std::uint32_t first, std::uint64_t many);

}  // namespace w45
