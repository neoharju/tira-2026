#include "machine.hpp"

#include <sched.h>

#include <algorithm>
#include <chrono>
#include <format>
#include <fstream>
#include <string_view>

#include "tira.hpp"

namespace w33 {

namespace {

// The first line of a small text file of the system, or "" if it is not there.
// The files are input: read at most 200 characters.
std::string first_line(const std::string& path) {
    std::ifstream in(path);
    std::string line;
    if (!in) return line;
    char c;
    while (line.size() < 200 && in.get(c) && c != '\n') line.push_back(c);
    return line;
}

std::string or_hidden(std::string text) { return text.empty() ? "not visible" : text; }

std::string cpu_model() {
    std::ifstream in("/proc/cpuinfo");
    std::string line;
    for (int i = 0; i < 64 && std::getline(in, line); ++i) {
        if (line.starts_with("model name")) {
            const auto colon = line.find(':');
            if (colon != std::string::npos) return line.substr(std::min(line.size(), colon + 2), 100);
        }
    }
    return "not visible";
}

}  // namespace

double steady_now() { return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count(); }

[[gnu::noinline]] std::uint64_t multiply_chain(std::uint64_t n, std::uint64_t x) {
    for (std::uint64_t i = 0; i < n; ++i) {
        x *= 0x9E3779B97F4A7C15ULL;
        tira::keep(x);  // the compiler must not replace the loop by a formula
    }
    return x;
}

double core_ghz() {
    const std::uint64_t n = 20'000'000;  // about 15 ms
    double best = 0;
    for (int round = 0; round < 5; ++round) {
        const double t0 = steady_now();
        tira::keep(multiply_chain(n, static_cast<std::uint64_t>(round) + 1));
        const double seconds = steady_now() - t0;
        best = std::max(best, 3.0 * static_cast<double>(n) / seconds / 1e9);  // the fastest round had the least noise
    }
    return best;
}

std::string machine_report() {
    const int cpu = sched_getcpu();
    cpu_set_t allowed;
    CPU_ZERO(&allowed);
    const int count = sched_getaffinity(0, sizeof allowed, &allowed) == 0 ? CPU_COUNT(&allowed) : 0;
    const std::string base = std::format("/sys/devices/system/cpu/cpu{}/", cpu < 0 ? 0 : cpu);

    std::string turbo = first_line("/sys/devices/system/cpu/intel_pstate/no_turbo");  // Intel: 1 means off
    if (!turbo.empty()) {
        turbo = turbo == "1" ? "off" : "on";
    } else {
        turbo = first_line("/sys/devices/system/cpu/cpufreq/boost");  // AMD and others: 1 means on
        if (!turbo.empty()) turbo = turbo == "1" ? "on" : "off";
    }

    std::string text;
    text += std::format("  CPU: {}\n", cpu_model());
    const std::string cpu_text = cpu < 0 ? "unknown" : std::to_string(cpu);
    text += std::format("  this thread runs on CPU {}, and it can use {} CPU{}\n", cpu_text, count, count == 1 ? "" : "s");
    text += std::format("  hardware threads of this core: {}\n", or_hidden(first_line(base + "topology/thread_siblings_list")));
    text += std::format("  frequency governor: {}\n", or_hidden(first_line(base + "cpufreq/scaling_governor")));
    text += std::format("  turbo: {}\n", or_hidden(turbo));
    text += std::format("  transparent huge pages: {}\n", or_hidden(first_line("/sys/kernel/mm/transparent_hugepage/enabled")));
    text += std::format("  clock speed of the core now: {:.2f} GHz (from a chain of multiplications)\n", core_ghz());
    return text;
}

}  // namespace w33
