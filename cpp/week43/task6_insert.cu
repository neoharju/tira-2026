// Task 6: put pairs into the hash table of table.hpp.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

void insert(cuda::stream_ref stream, span<const Slot> pairs, span<Slot> table) {
    // TODO: one thread for each pair. Many threads can want the same slot at the same time.
    (void)stream, (void)pairs, (void)table;
}

}  // namespace w43
