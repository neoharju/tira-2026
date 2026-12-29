// How w40_bench and w40_sweep print the result of one run, and how they read
// their arguments.
#pragma once
#include <sched.h>

#include <charconv>
#include <cmath>
#include <cstdlib>
#include <format>
#include <print>
#include <string>
#include <string_view>

#include "load.hpp"
#include "system.hpp"

namespace w40 {

[[nodiscard]] inline double ms(double ns) { return ns * 1e-6; }

// The part of the requests that got an answer in time.
[[nodiscard]] inline double answered_part(const Result& r) { return r.requests ? static_cast<double>(r.answered) / static_cast<double>(r.requests) : 1.0; }

[[nodiscard]] inline std::string describe(const Result& r) {
    std::string line = std::format("{:>9.0f} answers/s   p50 {:>8.3f} ms   p99 {:>8.3f} ms   p99.9 {:>8.3f} ms   max {:>8.3f} ms", r.throughput,
                                   ms(r.latency.percentile(50)), ms(r.latency.percentile(99)), ms(r.latency.percentile(99.9)),
                                   ms(static_cast<double>(r.latency.max())));
    if (r.rejected) line += std::format("   rejected {}", r.rejected);
    if (r.lost) line += std::format("   lost {}", r.lost);
    return line;
}

// The service and the client need their own cores. A program can have fewer than
// the computer: with OMP_PROC_BIND, OpenMP binds the first thread to one core, and
// all threads that it starts get only this core too. hardware_concurrency() does
// not see this.
inline void check_cores(int threads) {
    cpu_set_t mine;
    CPU_ZERO(&mine);
    if (sched_getaffinity(0, sizeof mine, &mine) == 0 && CPU_COUNT(&mine) <= threads)
        std::println("note: {} workers and the client share {} cores. Is OMP_PROC_BIND set, or did somebody limit the cores of this program?", threads, CPU_COUNT(&mine));
}

// "--rate 5000" -> 5000. Stops the program if the number is missing or invalid.
class Arguments {
public:
    Arguments(int argc, char** argv, std::string_view help) : argc_(argc), argv_(argv), help_(help) {}
    bool next() { return ++at_ < argc_; }
    [[nodiscard]] std::string_view word() const { return argv_[at_]; }
    [[nodiscard]] std::string text() {
        if (!next()) fail();
        return argv_[at_];
    }
    [[nodiscard]] double number() {
        const std::string s = text();
        double x = 0;
        const auto [ptr, ec] = std::from_chars(s.data(), s.data() + s.size(), x);
        if (ec != std::errc{} || ptr != s.data() + s.size() || !std::isfinite(x) || !(x > 0)) fail();
        return x;
    }
    [[nodiscard]] int positive_int(int min_value = 1, int max_value = 4096) {
        const std::string s = text();
        int x = 0;
        const auto [ptr, ec] = std::from_chars(s.data(), s.data() + s.size(), x);
        if (ec != std::errc{} || ptr != s.data() + s.size() || x < min_value || x > max_value) fail();
        return x;
    }
    [[noreturn]] void fail() const {
        std::print(stderr, "{}", help_);
        std::exit(2);
    }

private:
    int argc_;
    char** argv_;
    std::string_view help_;
    int at_ = 0;
};

[[nodiscard]] inline System find_system(std::string_view name) {
    for (System& s : all_systems())
        if (s.name == name) return s;
    std::print(stderr, "no system is called \"{}\". This build has:\n", name);
    for (const System& s : all_systems()) std::print(stderr, "  {:<10} {}\n", s.name, s.what);
    std::exit(2);
}

}  // namespace w40
