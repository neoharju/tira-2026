// Task 5: Cache-warming myth vs. reality lab.
// Compares Cold idle, Blanket cache warming (L1d/L2 pollution!), and Surgical hot-path
// warming on an identical bursty idle-then-active market tick trace.
#include "tasks.hpp"
#include "tira.hpp"

#include <immintrin.h>

#include <array>
#include <cstdint>
#include <vector>

namespace w52 {

namespace {

// Evicts a memory range from CPU caches using clflushopt / clflush so the burst arrival
// starts from a genuine cold-cache state.
void flush_range(const void* ptr, std::size_t bytes) noexcept {
    const auto* p = static_cast<const std::uint8_t*>(ptr);
    for (std::size_t off = 0; off < bytes; off += kCacheLine) {
        _mm_clflush(p + off);
    }
    _mm_mfence();
}

// Blanket warming anti-pattern: touches a 512 KiB "market universe" buffer during idle
// intervals, evicting the actual 8 KiB HotTradingState from L1d (32 KiB) and L2 (256 KiB).
std::uint64_t run_blanket_warmer(std::span<std::uint64_t> cold_universe, std::size_t step) noexcept {
    std::uint64_t acc = 0;
    const std::size_t n = cold_universe.size();
    for (std::size_t i = 0; i < n; i += 8) {
        const std::size_t idx = (i + step * 7) & (n - 1);
        cold_universe[idx] += 1;
        acc ^= cold_universe[idx];
    }
    tira::keep(acc);
    return acc;
}

// Surgical warming: prefetches ONLY the 8 KiB HotTradingState lines into L1d without
// touching cold buffers or polluting branch predictor state.
void run_surgical_warmer(const HotTradingState& state) noexcept {
    const auto* base = reinterpret_cast<const char*>(&state);
    constexpr std::size_t total = sizeof(HotTradingState);
    std::uint64_t touch = 0;
    for (std::size_t off = 0; off < total; off += kCacheLine) {
        _mm_prefetch(base + off, _MM_HINT_T0);
        touch += static_cast<std::uint64_t>(static_cast<unsigned char>(base[off]));
    }
    tira::keep(touch);
}

HotTradingState make_hot_state(std::uint64_t seed) {
    HotTradingState st{};
    std::uint64_t x = seed ^ 0xA5A5A5A55A5A5A5AULL;
    for (std::size_t i = 0; i < 256; ++i) {
        x = x * 6364136223846793005ULL + 1442695040888963407ULL;
        const std::int64_t base_px = 10'000 + static_cast<std::int64_t>((x >> 20) & 0x3FFFu);
        st.bid_px[i] = base_px;
        st.ask_px[i] = base_px + 2 + static_cast<std::int64_t>((x >> 8) & 0x7u);
        st.weights[i] = 1 + static_cast<std::int64_t>((x >> 36) & 0xFFu);
        st.limits[i] = 5'000 + static_cast<std::int64_t>((x >> 48) & 0xFFFu);
    }
    return st;
}

}  // namespace

std::int64_t evaluate_hot_tick(const HotTradingState& state, const WarmingTick& tick) noexcept {
    // Walks a small deterministic 16-symbol basket anchored at tick.symbol so the
    // latency depends squarely on whether HotTradingState is resident in L1d or evicted.
    std::int64_t signal = 0;
    const std::size_t start = tick.symbol & 0xFFu;
    for (std::size_t k = 0; k < 16; ++k) {
        const std::size_t idx = (start + k * 13u) & 0xFFu;
        const std::int64_t mid = (state.bid_px[idx] + state.ask_px[idx]) >> 1;
        const std::int64_t edge = (tick.ref_px - mid + tick.delta) * state.weights[idx];
        const std::int64_t lim = state.limits[idx];
        const std::int64_t clamped = edge > lim ? lim : (edge < -lim ? -lim : edge);
        signal += clamped;
    }
    return signal;
}

WarmingReport run_warming_experiment(std::span<const WarmingTick> ticks, std::uint64_t seed) {
    const HotTradingState state = make_hot_state(seed);
    // 512 KiB power-of-two buffer (65536 uint64s) > L1d (32 KiB) and L2 (256 KiB)
    std::vector<std::uint64_t> cold_universe(65536, seed);

    const auto run_mode = [&](WarmingMode mode, std::uint64_t& out_checksum) -> tira::asm_util::Percentiles {
        std::vector<double> samples;
        samples.reserve(ticks.size());
        std::uint64_t h = 0;

        for (std::size_t i = 0; i < ticks.size(); ++i) {
            // Every 16 ticks, simulate an idle gap between bursts
            if ((i & 15u) == 0u) {
                if (mode == WarmingMode::Cold) {
                    flush_range(&state, sizeof(state));
                } else if (mode == WarmingMode::Blanket) {
                    // Blanket warming sweeps a large cold universe right after HotState was used,
                    // thrashing L1d and L2 and evicting the true hot working set.
                    (void)run_blanket_warmer(cold_universe, i);
                } else {
                    // Surgical warming keeps only HotTradingState hot in L1d.
                    run_surgical_warmer(state);
                }
            }

            const std::uint64_t t0 = tira::asm_util::rdtsc_begin();
            const std::int64_t sig = evaluate_hot_tick(state, ticks[i]);
            const std::uint64_t t1 = tira::asm_util::rdtsc_end();
            tira::keep(sig);
            h = h * 1315423911ULL + static_cast<std::uint64_t>(sig);
            samples.push_back(static_cast<double>(t1 - t0));
        }

        out_checksum = h;
        return tira::asm_util::summarize_cycles(std::move(samples));
    };

    std::uint64_t chk_cold = 0, chk_blanket = 0, chk_surgical = 0;
    const auto p_cold = run_mode(WarmingMode::Cold, chk_cold);
    const auto p_blanket = run_mode(WarmingMode::Blanket, chk_blanket);
    const auto p_surgical = run_mode(WarmingMode::Surgical, chk_surgical);

    // Checksums must agree across all three warming strategies.
    const std::uint64_t combined = (chk_cold == chk_blanket && chk_blanket == chk_surgical) ? chk_surgical : 0ULL;
    return WarmingReport{
        .cold_cycles = p_cold,
        .blanket_cycles = p_blanket,
        .surgical_cycles = p_surgical,
        .checksum = combined,
    };
}

}  // namespace w52
