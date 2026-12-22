#include "usage.hpp"

#include <unistd.h>

#include <charconv>
#include <filesystem>
#include <format>
#include <fstream>

#include "service.hpp"

namespace w40 {

namespace {

std::string read_line(const std::filesystem::path& p) {
    std::ifstream in(p);
    std::string line;
    std::getline(in, line);
    return line;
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
                if (line.starts_with(key)) to = std::stoull(line.substr(key.size()));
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
    const double seconds = static_cast<double>(now_ns() - start_) * 1e-9;
    std::vector<ThreadUsage> list;
    for (const auto& [tid, now] : read_all()) {
        const auto old = before_.find(tid);
        const Counters b = old == before_.end() ? Counters{} : old->second;
        const auto rate = [&](std::uint64_t x, std::uint64_t y) { return static_cast<double>(x - y) / seconds; };
        list.push_back({now.name, tid == gettid(), rate(now.on_core, b.on_core) * 1e-9, rate(now.ready, b.ready) * 1e-9, rate(now.sleeps, b.sleeps),
                        rate(now.interrupted, b.interrupted)});
    }
    return list;
}

int UsageMeter::count_threads() { return static_cast<int>(read_all().size()); }

std::string usage_table(const std::vector<ThreadUsage>& threads) {
    std::string out = std::format("  {:<16}{:>10}{:>16}{:>12}{:>14}\n", "thread", "on a core", "ready, no core", "sleeps/s", "interrupted/s");
    ThreadUsage sum;
    for (const ThreadUsage& t : threads) {
        out += std::format("  {:<16}{:>9.1f}%{:>15.1f}%{:>12.0f}{:>14.0f}\n", t.name, 100 * t.on_core, 100 * t.ready, t.sleeps, t.interrupted);
        sum.on_core += t.on_core, sum.ready += t.ready, sum.sleeps += t.sleeps, sum.interrupted += t.interrupted;
    }
    out += std::format("  {:<16}{:>9.1f}%{:>15.1f}%{:>12.0f}{:>14.0f}\n", "all", 100 * sum.on_core, 100 * sum.ready, sum.sleeps, sum.interrupted);
    return out;
}

}  // namespace w40
