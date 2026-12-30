// Task 6: ELF STT_GNU_IFUNC dynamic multi-versioning dispatcher switching cleanly
// between AVX-512F and AVX2 standalone .S dot-product kernels with zero per-call dispatch branch.
#include "tasks.hpp"

#include <algorithm>

extern "C" {
float w53_dot_avx2_asm(const float* a, const float* b, std::size_t n) noexcept;
float w53_dot_avx512_asm(const float* a, const float* b, std::size_t n) noexcept;

using DotFn = float(const float*, const float*, std::size_t) noexcept;

// IFUNC resolver runs during dynamic relocation before main() and before ASan/TSan/C++ ctors.
// Must avoid touching non-trivial globals or sanitizer instrumentation.
#if defined(__clang__)
__attribute__((no_sanitize("address", "undefined", "thread")))
#else
[[gnu::no_sanitize("address", "undefined")]]
#endif
DotFn* w53_resolve_dot_ifunc() noexcept {
    __builtin_cpu_init();
    if (__builtin_cpu_supports("avx512f")) {
        return &w53_dot_avx512_asm;
    }
    return &w53_dot_avx2_asm;
}

[[gnu::ifunc("w53_resolve_dot_ifunc")]] float w53_dot_ifunc(const float* a, const float* b, std::size_t n) noexcept;
}

namespace w53 {

float dot_ifunc(std::span<const float> a, std::span<const float> b) noexcept {
    const std::size_t n = std::min(a.size(), b.size());
    if (n == 0) return 0.0f;
    return w53_dot_ifunc(a.data(), b.data(), n);
}

const char* active_ifunc_isa() noexcept {
    return tira::asm_util::has_avx512f() ? "avx512f" : "avx2";
}

}  // namespace w53
