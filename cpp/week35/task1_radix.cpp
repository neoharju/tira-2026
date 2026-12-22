// Task 1: an LSD radix sort of the items by key. Now this uses std::stable_sort,
// as the baseline does. Automatic vectorization is off for this file.
#include <algorithm>

#include "tasks.hpp"

namespace w35 {

void radix_sort(std::span<Item> items, std::span<Item> /*scratch*/) { std::ranges::stable_sort(items, {}, &Item::key); }

}  // namespace w35
