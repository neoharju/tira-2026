// Task 6: asm goto hot/cold out-of-lining placing slow error/overflow paths
// into .subsection 1 so the hot loop stays inside a single 32-byte DSB line.
// Compiled with -masm=intel (see CMakeLists.txt).
#include <cstddef>
#include <cstdint>
#include <limits>

#include "tasks.hpp"

namespace w50 {

namespace {
[[gnu::noinline, gnu::cold]] void record_error(CheckedResult& res, std::size_t idx) noexcept {
    if (res.error_count == 0) res.first_error_index = idx;
    ++res.error_count;
}
}  // namespace

CheckedResult checked_accumulate(std::span<const std::int64_t> values, std::int64_t max_abs) {
    CheckedResult res{};
    if (max_abs < 0) {
        if (!values.empty()) {
            res.error_count = values.size();
            res.first_error_index = 0;
        }
        return res;
    }

    const std::int64_t neg_max = -max_abs;
    std::int64_t sum = 0;
    const std::int64_t* const ptr = values.data();
    const std::size_t n = values.size();
    std::size_t i = 0;

    while (i < n) {
        {
            const std::int64_t v = ptr[i];
            // Hot path stays contiguous in .subsection 0: two compares + hardware
            // ADD + JO. Cold trampolines live in .subsection 1 at the tail of .text,
            // and the cold error handler sits after the loop return in .text.unlikely,
            // keeping the hot loop free of cold-path L1i/DSB footprint.
            asm goto(
                "cmp %[v], %[hi]\n\t"
                "jg  1f\n\t"
                "cmp %[v], %[lo]\n\t"
                "jl  1f\n\t"
                "add %[acc], %[v]\n\t"
                "jo  2f\n\t"
                ".subsection 1\n\t"
                "1:\n\t"
                "jmp %l[cold_error]\n\t"
                "2:\n\t"
                "sub %[acc], %[v]\n\t"
                "jmp %l[cold_error]\n\t"
                ".subsection 0\n\t"
                : [acc] "+r"(sum)
                : [v] "r"(v), [hi] "r"(max_abs), [lo] "r"(neg_max)
                : "cc"
                : cold_error);
        }
    next_iter:
        ++i;
    }

    res.sum = sum;
    return res;

cold_error:
    [[unlikely]] record_error(res, i);
    goto next_iter;
}

}  // namespace w50
