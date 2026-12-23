// Task 2: one pass of a radix sort. The simple version sorts by one bit after the other, with a scan for each of them.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

void sort_by_digit(cuda::stream_ref stream, span<const std::uint32_t> in, int digit, span<std::uint32_t> out) {
    baseline::sort_by_digit(stream, in, digit, out);
}

}  // namespace w43
