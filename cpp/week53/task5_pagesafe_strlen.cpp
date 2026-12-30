// Task 5: C++ wrappers for page-safe AVX2 strlen and memchr.
#include "tasks.hpp"

extern "C" {
std::size_t w53_pagesafe_strlen_asm(const char* s) noexcept;
const void* w53_pagesafe_memchr_asm(const void* s, int c, std::size_t n) noexcept;
}

namespace w53 {

std::size_t pagesafe_strlen(const char* s) noexcept { return w53_pagesafe_strlen_asm(s); }

const void* pagesafe_memchr(const void* s, int c, std::size_t n) noexcept {
    return w53_pagesafe_memchr_asm(s, c, n);
}

}  // namespace w53
