// Task 1: Core-to-core SPSC ring-buffer latency harness comparing bare spin,
// pause, prefetchw, and cldemote (runtime-guarded via has_cldemote()).
#include "tasks.hpp"

#include <pthread.h>
#include <sched.h>

#include <array>
#include <atomic>
#include <thread>
#include <vector>

extern "C" {
void w52_cldemote_line(const void* addr) noexcept;
void w52_prefetchw_line(void* addr) noexcept;
void w52_pause_once() noexcept;
}

namespace w52 {

namespace {

void try_pin_current_thread(int cpu) noexcept {
    if (cpu < 0) return;
    cpu_set_t cpuset;
    CPU_ZERO(&cpuset);
    CPU_SET(static_cast<unsigned>(cpu), &cpuset);
    (void)pthread_setaffinity_np(pthread_self(), sizeof(cpuset), &cpuset);
}

template <std::size_t Capacity>
class AlignedSpscRing {
    static_assert((Capacity & (Capacity - 1)) == 0, "Capacity must be a power of two");

public:
    AlignedSpscRing() {
        for (std::size_t i = 0; i < Capacity; ++i) {
            slots_[i].seq.store(i, std::memory_order_relaxed);
        }
    }

    struct alignas(kCacheLine) Slot {
        std::uint64_t payload = 0;
        std::atomic<std::uint64_t> seq{0};
    };

    bool try_push(std::uint64_t value, WaitStrategy strat, bool can_cldemote) noexcept {
        const std::uint64_t idx = head_;
        Slot& slot = slots_[idx & kMask];
        if (slot.seq.load(std::memory_order_acquire) != idx) {
            return false;
        }
        if (strat == WaitStrategy::PrefetchW || strat == WaitStrategy::Cldemote) {
            w52_prefetchw_line(&slots_[(idx + 1) & kMask]);
        }
        slot.payload = value;
        slot.seq.store(idx + 1, std::memory_order_release);
        if (strat == WaitStrategy::Cldemote && can_cldemote) {
            w52_cldemote_line(&slot);
        }
        head_ = idx + 1;
        return true;
    }

    bool try_pop(std::uint64_t& out, WaitStrategy strat, bool can_cldemote) noexcept {
        const std::uint64_t idx = tail_;
        Slot& slot = slots_[idx & kMask];
        if (slot.seq.load(std::memory_order_acquire) != idx + 1) {
            return false;
        }
        out = slot.payload;
        slot.seq.store(idx + Capacity, std::memory_order_release);
        if (strat == WaitStrategy::Cldemote && can_cldemote) {
            w52_cldemote_line(&slot);
        }
        tail_ = idx + 1;
        return true;
    }

private:
    static constexpr std::size_t kMask = Capacity - 1;
    alignas(kCacheLine) std::uint64_t head_ = 0;
    alignas(kCacheLine) std::uint64_t tail_ = 0;
    alignas(kCacheLine) std::array<Slot, Capacity> slots_{};
};

}  // namespace

SpscLatencyResult measure_spsc_pingpong(WaitStrategy strategy, std::size_t iters, int cpu_a, int cpu_b) {
    const bool can_cldemote = tira::asm_util::has_cldemote();
    const bool hw_cldemote = (strategy == WaitStrategy::Cldemote) && can_cldemote;

    AlignedSpscRing<64> ping;
    AlignedSpscRing<64> pong;
    std::atomic<bool> ready{false};
    std::vector<double> samples;
    samples.reserve(iters);

    std::jthread responder([&] {
        try_pin_current_thread(cpu_b);
        ready.store(true, std::memory_order_release);
        for (std::size_t i = 0; i < iters; ++i) {
            std::uint64_t v = 0;
            while (!ping.try_pop(v, strategy, can_cldemote)) {
                if (strategy == WaitStrategy::Pause) w52_pause_once();
            }
            const std::uint64_t reply = v ^ 0x9E3779B97F4A7C15ULL;
            while (!pong.try_push(reply, strategy, can_cldemote)) {
                if (strategy == WaitStrategy::Pause) w52_pause_once();
            }
        }
    });

    try_pin_current_thread(cpu_a);
    while (!ready.load(std::memory_order_acquire)) {
        w52_pause_once();
    }

    std::uint64_t checksum = 0;
    for (std::size_t i = 0; i < iters; ++i) {
        const std::uint64_t t0 = tira::asm_util::rdtsc_begin();
        const std::uint64_t msg = i + 1;
        while (!ping.try_push(msg, strategy, can_cldemote)) {
            if (strategy == WaitStrategy::Pause) w52_pause_once();
        }
        std::uint64_t resp = 0;
        while (!pong.try_pop(resp, strategy, can_cldemote)) {
            if (strategy == WaitStrategy::Pause) w52_pause_once();
        }
        const std::uint64_t t1 = tira::asm_util::rdtsc_end();
        checksum = checksum * 1315423911ULL + resp;
        samples.push_back(static_cast<double>(t1 - t0) * 0.5);
    }

    return SpscLatencyResult{
        .one_way_cycles = tira::asm_util::summarize_cycles(std::move(samples)),
        .checksum = checksum,
        .used_hw_cldemote = hw_cldemote,
    };
}

}  // namespace w52
