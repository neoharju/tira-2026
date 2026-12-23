// Task 1: the histograms of the four bytes of all keys. The simple version needs four atomic operations for each key.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

void histograms(cuda::stream_ref stream, span<const std::uint32_t> keys, span<std::uint32_t> counts) { baseline::histograms(stream, keys, counts); }

}  // namespace w43
