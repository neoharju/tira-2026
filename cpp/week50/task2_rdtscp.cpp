#include <algorithm>
#include <cstdint>
#include <limits>

#include "asm_bench.hpp"
#include "tasks.hpp"
#include "tira.hpp"

extern "C" {
std::uint64_t w50_lat_add(std::uint64_t iters);
std::uint64_t w50_tput_add(std::uint64_t iters);
std::uint64_t w50_lat_imul(std::uint64_t iters);
std::uint64_t w50_tput_imul(std::uint64_t iters);
std::uint64_t w50_lat_fma(std::uint64_t iters);
std::uint64_t w50_tput_fma(std::uint64_t iters);
}

namespace w50 {

namespace {
template <class Fn>
double min_tsc_per_op(Fn fn, std::uint64_t iters) {
    constexpr int warmup = 3;
    constexpr int trials = 9;
    const double total_ops = static_cast<double>(iters) * 64.0;
    for (int w = 0; w < warmup; ++w) tira::keep(fn(iters));
    double best = std::numeric_limits<double>::max();
    for (int t = 0; t < trials; ++t) {
        const std::uint64_t t0 = tira::asm_util::rdtsc_begin();
        const std::uint64_t sink = fn(iters);
        const std::uint64_t t1 = tira::asm_util::rdtsc_end();
        tira::keep(sink);
        if (t1 > t0) {
            best = std::min(best, static_cast<double>(t1 - t0) / total_ops);
        }
    }
    return best;
}
}  // namespace

MicroArchMetrics measure_microarch(std::uint64_t iters) {
    if (iters == 0) iters = 1;
    MicroArchMetrics m{};
    // Calibrate against 1-cycle serial ADD chain so results reflect true core
    // clock cycles even when turbo boost shifts core frequency above nominal TSC.
    m.add_lat_tsc = min_tsc_per_op(w50_lat_add, iters);
    m.add_tput_tsc = min_tsc_per_op(w50_tput_add, iters);
    m.imul_lat_tsc = min_tsc_per_op(w50_lat_imul, iters);
    m.imul_tput_tsc = min_tsc_per_op(w50_tput_imul, iters);
    m.fma_lat_tsc = min_tsc_per_op(w50_lat_fma, iters);
    m.fma_tput_tsc = min_tsc_per_op(w50_tput_fma, iters);

    const double ref = m.add_lat_tsc > 0.0 ? m.add_lat_tsc : 1.0;
    m.add_lat_cycles = m.add_lat_tsc / ref;
    m.add_tput_cycles = m.add_tput_tsc / ref;
    m.imul_lat_cycles = m.imul_lat_tsc / ref;
    m.imul_tput_cycles = m.imul_tput_tsc / ref;
    m.fma_lat_cycles = m.fma_lat_tsc / ref;
    m.fma_tput_cycles = m.fma_tput_tsc / ref;
    return m;
}

}  // namespace w50
