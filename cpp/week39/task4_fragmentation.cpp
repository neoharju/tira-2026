// Task 4: the usage of a heap, and the best size classes. heap_usage does nothing
// yet. best_classes is the dynamic program of the baseline: it is correct, and
// needs O(k n^2) time.
#include "tasks.hpp"

namespace w39 {

Usage heap_usage(std::span<const Event> trace, std::span<const std::uint32_t> classes) {
    (void)trace;  // TODO
    (void)classes;
    return {};
}

std::vector<std::uint32_t> best_classes(std::span<const SizeCount> histogram, std::size_t k) {
    return baseline::best_classes(histogram, k);
}

}  // namespace w39
