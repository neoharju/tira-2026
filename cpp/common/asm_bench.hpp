// Low-level measurement & CPUID helpers for Part VII (weeks 50-53: x86-64 assembly).
#pragma once

#include <algorithm>
#include <array>
#include <cstdint>
#include <print>
#include <vector>

namespace tira::asm_util {

// Serialized start/stop cycle counter using LFENCE + RDTSC / RDTSCP.
inline std::uint64_t rdtsc_begin() noexcept {
    std::uint32_t lo = 0, hi = 0;
    asm volatile("lfence\n\trdtsc" : "=a"(lo), "=d"(hi) : : "memory");
    return (std::uint64_t{hi} << 32) | lo;
}

inline std::uint64_t rdtsc_end() noexcept {
    std::uint32_t lo = 0, hi = 0, aux = 0;
    asm volatile("rdtscp\n\tlfence" : "=a"(lo), "=d"(hi), "=c"(aux) : : "memory");
    return (std::uint64_t{hi} << 32) | lo;
}

inline std::array<std::uint32_t, 4> cpuid(std::uint32_t leaf, std::uint32_t subleaf = 0) noexcept {
    std::uint32_t a = 0, b = 0, c = 0, d = 0;
    asm volatile("cpuid" : "=a"(a), "=b"(b), "=c"(c), "=d"(d) : "a"(leaf), "c"(subleaf));
    return {a, b, c, d};
}

inline bool has_avx512f() noexcept {
    __builtin_cpu_init();
    return __builtin_cpu_supports("avx512f");
}

inline bool has_avx512_vnni() noexcept {
    __builtin_cpu_init();
    return __builtin_cpu_supports("avx512vnni");
}

inline bool has_gfni() noexcept {
    __builtin_cpu_init();
    return __builtin_cpu_supports("gfni");
}

inline bool has_adx() noexcept {
    __builtin_cpu_init();
    return __builtin_cpu_supports("adx");
}

inline bool has_aes() noexcept {
    __builtin_cpu_init();
    return __builtin_cpu_supports("aes");
}

inline bool has_pclmul() noexcept {
    __builtin_cpu_init();
    return __builtin_cpu_supports("pclmul");
}

inline bool has_cldemote() noexcept {
    if (cpuid(0)[0] < 7) return false;
    return (cpuid(7, 0)[2] & (1u << 25)) != 0;
}

inline bool has_waitpkg() noexcept {
    if (cpuid(0)[0] < 7) return false;
    return (cpuid(7, 0)[2] & (1u << 5)) != 0;
}

inline bool has_amx_bf16() noexcept {
    if (cpuid(0)[0] < 7) return false;
    return (cpuid(7, 0)[3] & (1u << 22)) != 0;
}

struct Percentiles {
    double p50 = 0.0;
    double p99 = 0.0;
    double p999 = 0.0;
    double min = 0.0;
};

inline Percentiles summarize_cycles(std::vector<double> samples) {
    if (samples.empty()) return {};
    std::ranges::sort(samples);
    const auto at = [&](double q) {
        const double idx = q * static_cast<double>(samples.size() - 1);
        const auto lo = static_cast<std::size_t>(idx);
        const auto hi = std::min(lo + 1, samples.size() - 1);
        return samples[lo] + (samples[hi] - samples[lo]) * (idx - static_cast<double>(lo));
    };
    return Percentiles{.p50 = at(0.50), .p99 = at(0.99), .p999 = at(0.999), .min = samples.front()};
}

}  // namespace tira::asm_util
