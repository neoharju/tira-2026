// Task 2: Low-power sub-microsecond polling with umonitor/umwait/tpause,
// runtime-guarded via has_waitpkg() with a clean pause fallback on pre-WAITPKG CPUs.
#include "tasks.hpp"

extern "C" {
int w52_umwait_once_asm(const std::uint64_t* addr, std::uint64_t expected, std::uint64_t deadline_tsc,
                        std::uint32_t control) noexcept;
int w52_tpause_until_asm(std::uint64_t deadline_tsc, std::uint32_t control) noexcept;
void w52_pause_once() noexcept;
}

namespace w52 {

WaitResult wait_until_changed(const std::atomic<std::uint64_t>& flag, std::uint64_t expected,
                              std::uint64_t max_cycles, bool c01_fast) {
    const std::uint64_t start = tira::asm_util::rdtsc_begin();
    const std::uint64_t deadline = start + max_cycles;
    const bool use_waitpkg = tira::asm_util::has_waitpkg();
    const std::uint32_t ctrl = c01_fast ? 1u : 0u;

    std::uint64_t polls = 0;
    for (;;) {
        const std::uint64_t cur = flag.load(std::memory_order_acquire);
        ++polls;
        if (cur != expected) {
            return WaitResult{.value = cur, .timed_out = false, .used_waitpkg = use_waitpkg, .polls = polls};
        }
        const std::uint64_t now = tira::asm_util::rdtsc_end();
        if (now >= deadline) {
            return WaitResult{.value = cur, .timed_out = true, .used_waitpkg = use_waitpkg, .polls = polls};
        }
        if (use_waitpkg) {
            // Re-arm monitor and enter C0.1/C0.2 until a write invalidates the cache line or deadline hits.
            const auto* raw_ptr = reinterpret_cast<const std::uint64_t*>(&flag);
            (void)w52_umwait_once_asm(raw_ptr, expected, deadline, ctrl);
        } else {
            w52_pause_once();
        }
    }
}

bool timed_pause_cycles(std::uint64_t cycles, bool c01_fast) {
    const std::uint64_t start = tira::asm_util::rdtsc_begin();
    const std::uint64_t deadline = start + cycles;
    if (tira::asm_util::has_waitpkg()) {
        const std::uint32_t ctrl = c01_fast ? 1u : 0u;
        while (tira::asm_util::rdtsc_end() < deadline) {
            (void)w52_tpause_until_asm(deadline, ctrl);
        }
        return true;
    }
    while (tira::asm_util::rdtsc_end() < deadline) {
        w52_pause_once();
    }
    return false;
}

}  // namespace w52
