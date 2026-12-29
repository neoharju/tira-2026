// Task 7: C++ wrapper around hand-tuned overlapping small + streaming large memcpy.
#include "tasks.hpp"

extern "C" void* w53_memcpy_asm(void* dst, const void* src, std::size_t n) noexcept;

namespace w53 {

void* fast_memcpy(void* dst, const void* src, std::size_t n) noexcept { return w53_memcpy_asm(dst, src, n); }

}  // namespace w53
