// Task 4: the whole radix sort. This version calls your function of task 2 four times.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

void radix_sort(cuda::stream_ref stream, span<std::uint32_t> keys, span<std::uint32_t> other) {
    for (int digit = 0; digit < 4; digit += 2) {
        sort_by_digit(stream, keys, digit, other);
        sort_by_digit(stream, other, digit + 1, keys);
    }
}

}  // namespace w43
