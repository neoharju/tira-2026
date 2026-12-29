// Task 2: Constant-time assembly wrappers and Dudect-style Welch's t-test helper.
#include "tasks.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

extern "C" {
void w53_ct_cswap_u64_asm(std::uint64_t* a, std::uint64_t* b, std::size_t count, std::uint64_t swap_bit) noexcept;
void w53_ct_lookup_32b_asm(const void* table, std::size_t num_entries, std::size_t secret_idx, void* out32) noexcept;
}

namespace w53 {

void ct_cswap_u64(std::span<std::uint64_t> a, std::span<std::uint64_t> b, std::uint64_t swap_bit) noexcept {
    const std::size_t n = std::min(a.size(), b.size());
    w53_ct_cswap_u64_asm(a.data(), b.data(), n, swap_bit);
}

void ct_lookup_32b(std::span<const std::array<std::uint8_t, 32>> table, std::size_t secret_idx,
                   std::array<std::uint8_t, 32>& out) noexcept {
    w53_ct_lookup_32b_asm(table.data(), table.size(), secret_idx, out.data());
}

double measure_ct_cswap_welch_t(std::size_t samples) {
    if (samples < 16) return 0.0;
    alignas(64) std::array<std::uint64_t, 16> a{};
    alignas(64) std::array<std::uint64_t, 16> b{};
    for (std::size_t i = 0; i < a.size(); ++i) {
        a[i] = 0x1000ULL + i;
        b[i] = 0x2000ULL + i;
    }

    auto next_u64 = [](std::uint64_t& s) noexcept -> std::uint64_t {
        s += 0x9E3779B97F4A7C15ULL;
        std::uint64_t z = s;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    };

    std::uint64_t state = 0x53C70001ULL;
    // Warm up L1d, branch predictor, and turbo state before recording samples so
    // cold-start transients cannot skew class 0 vs class 1.
    for (std::size_t w = 0; w < 2048; ++w) {
        w53_ct_cswap_u64_asm(a.data(), b.data(), a.size(), next_u64(state) & 1ULL);
    }

    std::vector<double> c0, c1;
    c0.reserve(samples + samples / 4);
    c1.reserve(samples + samples / 4);

    // Random per-sample class assignment (Dudect protocol) cancels clock/thermal drift.
    for (std::size_t i = 0; i < 2 * samples; ++i) {
        const std::uint64_t secret = next_u64(state) & 1ULL;
        const std::uint64_t t0 = tira::asm_util::rdtsc_begin();
        w53_ct_cswap_u64_asm(a.data(), b.data(), a.size(), secret);
        const std::uint64_t t1 = tira::asm_util::rdtsc_end();
        const double cyc = static_cast<double>(t1 - t0);
        if (secret == 0) {
            c0.push_back(cyc);
        } else {
            c1.push_back(cyc);
        }
    }

    // Standard Dudect percentile cropping: discard top 5% OS preemption/SMI outliers.
    const auto stats = [](std::vector<double>& v) -> std::tuple<double, double, std::size_t> {
        std::ranges::sort(v);
        const std::size_t lo = v.size() / 100;
        const std::size_t hi = std::max<std::size_t>(lo + 2, (v.size() * 95) / 100);
        const std::size_t keep = hi - lo;
        double mean = 0.0;
        for (std::size_t i = lo; i < hi; ++i) mean += v[i];
        mean /= static_cast<double>(keep);
        double var = 0.0;
        for (std::size_t i = lo; i < hi; ++i) {
            const double d = v[i] - mean;
            var += d * d;
        }
        var /= static_cast<double>(keep - 1);
        return {mean, var, keep};
    };

    const auto [m0, v0, n0] = stats(c0);
    const auto [m1, v1, n1] = stats(c1);
    const double denom = std::sqrt(v0 / static_cast<double>(n0) + v1 / static_cast<double>(n1));
    if (denom <= 1e-12) return 0.0;
    return (m0 - m1) / denom;
}

}  // namespace w53
