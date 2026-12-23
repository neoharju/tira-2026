// Week 40: the curve of a service. It raises the rate step by step, until the
// service cannot follow any more, and prints one line for each rate. This file
// is given.
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <exception>
#include <print>

#include "report.hpp"
#include "tira.hpp"
#include "usage.hpp"

namespace {

using namespace w40;

constexpr std::string_view help = R"(w40_sweep links:0 [links:1 ...]   the latency at each rate, until the service cannot follow
  --from 1000      the first rate
  --to 4000000     the last one
  --factor 1.5     the next rate is this many times higher
  --seconds 2      the length of a step
  --threads 8      how many threads the service can start
  --csv            only commas and numbers, for a plot
)";

struct Setting {
    double from = 1000, to = 4e6, factor = 1.5, seconds = 2;
    int threads = 8;
    bool csv = false;
};

// One sign for each factor of 1.5 above a microsecond: with a normal scale, the interesting part has no height.
std::string bar(double p99_ms) { return std::string(static_cast<std::size_t>(std::clamp(std::log(p99_ms * 1000) / std::log(1.5), 0.0, 45.0)), '#'); }

bool sweep(const System& system, const Setting& s) {
    if (s.csv) std::println("system,rate,answers,p50_ms,p99_ms,p999_ms,rejected,lost,cores");
    else std::println("{}: {}\n{:>10}{:>11}{:>10}{:>10}{:>10}{:>10}{:>7}", system.name, system.what, "rate/s", "answers/s", "p50 ms", "p99 ms", "p99.9 ms", "not ok", "cores");
    const std::unique_ptr<Bench> bench = system.load();
    bench->start({.threads = s.threads});
    double best = 0;
    int step = 0;
    for (double rate = s.from; rate <= s.to; rate *= s.factor) {
        bench->ask({.rate = rate, .seconds = s.seconds, .warmup = 0.5, .seed = tira::round_seed(4040, step++)});
        const UsageMeter meter;
        const Result r = bench->send();
        double cores = 0;  // of the service
        for (const ThreadUsage& t : meter.threads()) cores += t.caller ? 0 : t.on_core;
        try {
            bench->check();
        } catch (const std::exception& error) {
            std::println("  WRONG: {}", error.what());
            return false;
        }
        const double p50 = ms(r.latency.percentile(50)), p99 = ms(r.latency.percentile(99)), p999 = ms(r.latency.percentile(99.9));
        const double bad = 1 - answered_part(r);
        if (s.csv) std::println("{},{:.0f},{:.0f},{:.4f},{:.4f},{:.4f},{},{},{:.2f}", system.name, rate, r.throughput, p50, p99, p999, r.rejected, r.lost, cores);
        else std::println("{:>10.0f}{:>11.0f}{:>10.3f}{:>10.3f}{:>10.3f}{:>9.2f}%{:>7.2f} {}", rate, r.throughput, p50, p99, p999, 100 * bad, cores, bar(p99));
        if (bad <= 0.001 && p99 <= system.goal.p99_ms) best = rate;
        if (r.throughput < 0.8 * rate) break;  // the curve has its end
    }
    if (!s.csv) std::println("the highest rate of these with p99 <= {:.1f} ms: {:.0f} requests/s\n", system.goal.p99_ms, best);
    return true;
}

}  // namespace

int main(int argc, char** argv) {
    Setting s;
    std::vector<System> systems;
    for (Arguments a(argc, argv, help); a.next();) {
        const std::string_view w = a.word();
        if (w == "--from") s.from = a.number();
        else if (w == "--to") s.to = a.number();
        else if (w == "--factor") s.factor = std::max(1.01, a.number());
        else if (w == "--seconds") s.seconds = a.number();
        else if (w == "--threads") s.threads = static_cast<int>(a.number());
        else if (w == "--csv") s.csv = true;
        else if (w.starts_with("-")) a.fail();
        else systems.push_back(find_system(w));
    }
    if (systems.empty()) {
        std::print("{}", help);
        return 2;
    }
    if (!s.csv) check_cores(s.threads);
    bool ok = true;
    for (const System& system : systems) ok &= sweep(system, s);
    return ok ? EXIT_SUCCESS : EXIT_FAILURE;
}
