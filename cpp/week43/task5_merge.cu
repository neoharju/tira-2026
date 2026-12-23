// Task 5: two sorted arrays become one. In the simple version, each item finds its place with a binary search in the other
// array.
#include <cuda/launch>

#include "tasks.hpp"

namespace w43 {

void merge(cuda::stream_ref stream, span<const Item> a, span<const Item> b, span<Item> out) { baseline::merge(stream, a, b, out); }

}  // namespace w43
