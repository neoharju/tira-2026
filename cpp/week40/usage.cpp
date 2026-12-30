#include "usage.hpp"

#include <unistd.h>

#include <algorithm>
#include <charconv>
#include <filesystem>
#include <format>
#include <fstream>
#include <string_view>

#include "service.hpp"

namespace w40 {

namespace {

std::string read_line(const std::filesystem::path& p) {
    std::ifstream in(p);
    std::string line;
    std::getline(in, line);
    return line;
}

bool schedstats_disabled() {
    const std::string line = read_line("/proc/sys/kernel/sched_schedstats");
    return line == "0";
}

}  // namespace

std::map<int, UsageMeter::Counters> UsageMeter::read_all() {
    std::map<int, Counters> all;
    std::error_code error;
    for (const auto& entry : std::filesystem::directory_iterator("/proc/self/task", error)) {
        const std::string id = entry.path().filename().string();
        int tid = 0;
        if (std::from_chars(id.data(), id.data() + id.size(), tid).ec != std::errc{}) continue;
        Counters c;
        c.name = read_line(entry.path() / "comm");
        if (std::ifstream in(entry.path() / "schedstat"); in) in >> c.on_core >> c.ready;  // nanoseconds
        std::ifstream status(entry.path() / "status");
        for (std::string line; std::getline(status, line);) {
            const auto value = [&](std::string_view key, std::uint64_t& to) {
                if (!line.starts_with(key)) return;
                std::string_view rest = std::string_view(line).substr(key.size());
                while (!rest.empty() && (rest.front() == ' ' || rest.front() == '\t')) rest.remove_prefix(1);
                std::uint64_t parsed = 0;
                if (std::from_chars(rest.data(), rest.data() + rest.size(), parsed).ec == std::errc{}) to = parsed;
            };
            value("voluntary_ctxt_switches:", c.sleeps);
            value("nonvoluntary_ctxt_switches:", c.interrupted);
        }
        if (!c.name.empty()) all[tid] = c;  // a thread can end while we read
    }
    return all;
}

UsageMeter::UsageMeter() : start_(now_ns()), before_(read_all()) {}

std::vector<ThreadUsage> UsageMeter::threads() const {
    const std::uint64_t now = now_ns();
    const double seconds = std::max(1e-9, static_cast<double>(now > start_ ? now - start_ : 0) * 1e-9);
    std::vector<ThreadUsage> list;
    for (const auto& [tid, cur] : read_all()) {
        const auto old = before_.find(tid);
        const Counters b = old == before_.end() ? Counters{} : old->second;
        const auto rate = [&](std::uint64_t x, std::uint64_t y) { return x >= y ? static_cast<double>(x - y) / seconds : 0.0; };
        list.push_back({cur.name, tid == gettid(), rate(cur.on_core, b.on_core) * 1e-9, rate(cur.ready, b.ready) * 1e-9, rate(cur.sleeps, b.sleeps),
                        rate(cur.interrupted, b.interrupted)});
    }
    return list;
}

int UsageMeter::count_threads() { return static_cast<int>(read_all().size()); }

std::string usage_table(const std::vector<ThreadUsage>& threads) {
    std::vector<ThreadUsage> sorted = threads;
    std::ranges::stable_sort(sorted, {}, &ThreadUsage::name);
    std::string out = std::format("  {:<16}{:>10}{:>16}{:>12}{:>14}\n", "thread", "on a core", "ready, no core", "sleeps/s", "interrupted/s");
    ThreadUsage sum;
    for (const ThreadUsage& t : sorted) {
        out += std::format("  {:<16}{:>9.1f}%{:>15.1f}%{:>12.0f}{:>14.0f}\n", t.name, 100 * t.on_core, 100 * t.ready, t.sleeps, t.interrupted);
        sum.on_core += t.on_core, sum.ready += t.ready, sum.sleeps += t.sleeps, sum.interrupted += t.interrupted;
    }
    out += std::format("  {:<16}{:>9.1f}%{:>15.1f}%{:>12.0f}{:>14.0f}\n", "all", 100 * sum.on_core, 100 * sum.ready, sum.sleeps, sum.interrupted);
    if (schedstats_disabled())
        out += "  note: /proc/sys/kernel/sched_schedstats is 0, so 'ready, no core' may read as 0 (enable with: sudo sysctl kernel.sched_schedstats=1)\n";
    return out;
}

}  // namespace w40
