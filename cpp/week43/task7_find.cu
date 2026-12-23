// Task 7: find keys in the hash table of table.hpp.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

void find(cuda::stream_ref stream, span<const Slot> table, span<const std::uint32_t> keys, span<std::uint32_t> values) {
    // TODO: one thread for each key. A bucket has 32 bytes, and a thread can load all of it at once.
    (void)stream, (void)table, (void)keys, (void)values;
}

}  // namespace w43
