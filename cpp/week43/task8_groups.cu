// Task 8: how often does each key occur? The simple version sorts the keys and counts the runs of equal ones.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

std::size_t count_groups(cuda::stream_ref stream, span<const std::uint32_t> keys, span<Slot> groups) {
    return baseline::count_groups(stream, keys, groups);
}

}  // namespace w43
