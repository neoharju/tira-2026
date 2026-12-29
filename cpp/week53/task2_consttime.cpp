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
    std::array<std::uint64_t, 8> a{1, 2, 3, 4, 5, 6, 7, 8};
    std::array<std::uint64_t, 8> b{9, 10, 11, 12, 13, 14, 15, 16};

    std::vector<double> c0, c1;
    c0.reserve(samples);
    c1.reserve(samples);

    // Interleave class 0 (swap=0) and class 1 (swap=1) to cancel drift
    std::uint64_t state = 0x53C70001ULL;
    for (std::size_t i = 0; i < 2 * samples; ++i) {
        state = state * 6364136223846793005ULL + 1442695040888963407ULL;
        const std::uint64_t secret = (i & 1u) ^ ((state >> 63) & 1u);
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

    // Trim top 5% OS preemption outliers before computing Welch's t-statistic (standard Dudect)
    const auto stats = [](std::vector<double>& v) -> std::tuple<double, double, std::size_t> {
        std::ranges::sort(v);
        const std::size_t keep = std::max<std::size_t>(2, (v.size() * 95) / 100);
        double mean = 0.0;
        for (std::size_t i = 0; i < keep; ++i) mean += v[i];
        mean /= static_cast<double>(keep);
        double var = 0.0;
        for (std::size_t i = 0; i < keep; ++i) {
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
