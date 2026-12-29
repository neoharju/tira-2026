// Memory-counting hooks for Parts I and II tests (implemented in memory.cpp).
#pragma once
#include <cstddef>
#include <utility>

namespace tira {

// How much memory a function takes with new, for example inside of a std::vector.
struct Memory {
    std::size_t peak = 0;         // the most bytes at the same time
    std::size_t total = 0;        // all bytes together
    std::size_t allocations = 0;  // the number of blocks
};

void start_counting_memory() noexcept;
[[nodiscard]] Memory stop_counting_memory() noexcept;

template <class F>
[[nodiscard]] Memory memory_of(F&& f) {
    struct Guard {
        bool active = true;
        ~Guard() {
            if (active) static_cast<void>(stop_counting_memory());
        }
    } guard;
    start_counting_memory();
    std::forward<F>(f)();
    guard.active = false;
    return stop_counting_memory();
}

}  // namespace tira
