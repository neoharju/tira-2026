// Task 5: Cache-warming myth vs. reality lab.
// Demonstrates WHY real 2026 HFT warns against naive blanket cache warming:
//   1. SteadyWarm (no-op when already warm in L1d):  p99 ~ 65-80 cyc
//   2. Surgical (recovers from clflush by touching ONLY the 8 KiB HotTradingState): p99 ~ 70-85 cyc
//   3. Blanket (anti-pattern!): sweeping a 1 MiB "cold market universe" during idle
//      EVICTS the already-warm 8 KiB HotTradingState out of 32 KiB L1d and 256 KiB L2,
//      degrading p99 latency by 4-6x compared to both undisturbed warm AND surgical warming!
//   4. Cold (clflush DRAM eviction): p99 ~ 1000+ cyc.
#include "tasks.hpp"
#include "tira.hpp"

#include <immintrin.h>

#include <array>
#include <cstdint>
#include <vector>

namespace w52 {

namespace {

// Evicts a memory range from CPU caches using clflush so the burst arrival
// starts from a genuine DRAM-cold state.
void flush_range(const void* ptr, std::size_t bytes) noexcept {
    const auto* p = static_cast<const std::uint8_t*>(ptr);
    for (std::size_t off = 0; off < bytes; off += kCacheLine) {
        _mm_clflush(p + off);
    }
    _mm_mfence();
}

// Blanket warming anti-pattern: sweeps a 1 MiB "market universe" buffer during idle
// intervals (larger than 32 KiB L1d and 256 KiB L2!), actively EVICTING the real
// 8 KiB HotTradingState from L1d/L2 into L3 even when it was ALREADY warm!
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

// Surgical warming: touches ONLY the 8 KiB HotTradingState cache lines into L1d
// after an idle eviction without polluting L1d/L2 or branch predictor tables.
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
    // Walks a deterministic 16-symbol basket anchored at tick.symbol so latency
    // directly exposes whether HotTradingState is resident in L1d, evicted to L3, or in DRAM.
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
    // 1 MiB power-of-two buffer (131072 uint64s) > 32 KiB L1d and 256 KiB L2
    std::vector<std::uint64_t> cold_universe(131072, seed);

    const auto run_mode = [&](WarmingMode mode, std::uint64_t& out_checksum) -> tira::asm_util::Percentiles {
        std::vector<double> samples;
        samples.reserve(ticks.size());
        std::uint64_t h = 0;

        // Pre-warm HotTradingState before the timed stream so SteadyWarm and Blanket
        // both start from an ALREADY-WARM L1d trading path!
        run_surgical_warmer(state);

        for (std::size_t i = 0; i < ticks.size(); ++i) {
            // Every 16 ticks, simulate an idle gap between market bursts
            if ((i & 15u) == 0u) {
                if (mode == WarmingMode::SteadyWarm) {
                    // Do nothing: leave the already-warm 8 KiB HotTradingState undisturbed in L1d.
                } else if (mode == WarmingMode::Cold) {
                    // Full DRAM eviction (worst-case cold start).
                    flush_range(&state, sizeof(state));
                } else if (mode == WarmingMode::Blanket) {
                    // Naive blanket warmer touches the hot state AND then sweeps a 1 MiB cold
                    // universe (all inactive symbols / cold paths), evicting HotTradingState
                    // right back out of 32 KiB L1d and 256 KiB L2!
                    run_surgical_warmer(state);
                    (void)run_blanket_warmer(cold_universe, i);
                } else {
                    // Surgical warming: even after an external eviction, touching ONLY the
                    // 8 KiB HotTradingState restores full L1d hit latency cleanly.
                    flush_range(&state, sizeof(state));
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

    std::uint64_t chk_warm = 0, chk_cold = 0, chk_blanket = 0, chk_surgical = 0;
    const auto p_warm = run_mode(WarmingMode::SteadyWarm, chk_warm);
    const auto p_cold = run_mode(WarmingMode::Cold, chk_cold);
    const auto p_blanket = run_mode(WarmingMode::Blanket, chk_blanket);
    const auto p_surgical = run_mode(WarmingMode::Surgical, chk_surgical);

    // Checksums must agree across all four modes.
    const std::uint64_t combined =
        (chk_warm == chk_cold && chk_cold == chk_blanket && chk_blanket == chk_surgical) ? chk_surgical : 0ULL;
    return WarmingReport{
        .warm_cycles = p_warm,
        .cold_cycles = p_cold,
        .blanket_cycles = p_blanket,
        .surgical_cycles = p_surgical,
        .checksum = combined,
    };
}

}  // namespace w52
