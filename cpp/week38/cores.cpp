// Week 38: threads on cores of their own (given).
#include "cores.hpp"

#include <pthread.h>
#include <sched.h>

#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <format>
#include <fstream>
#include <latch>
#include <print>
#include <utility>

namespace w38 {

namespace {
std::vector<int> find_cores() {
    cpu_set_t allowed;
    CPU_ZERO(&allowed);
    sched_getaffinity(0, sizeof allowed, &allowed);
    std::vector<int> first, second, seen;
    for (int cpu = 0; cpu < CPU_SETSIZE; ++cpu) {
        if (!CPU_ISSET(cpu, &allowed)) continue;
        int core = cpu;  // the smallest number of the hardware threads of its core
        std::ifstream(std::format("/sys/devices/system/cpu/cpu{}/topology/thread_siblings_list", cpu)) >> core;
        const bool new_core = std::ranges::find(seen, core) == seen.end();
        (new_core ? first : second).push_back(cpu);
        if (new_core) seen.push_back(core);
    }
    first.insert(first.end(), second.begin(), second.end());
    if (first.empty()) first.push_back(0);
    return first;
}
}  // namespace

const std::vector<int>& cores() {
    static const std::vector<int> list = find_cores();
    return list;
}

void on_cores(unsigned threads, const std::function<void(unsigned)>& f) {
    const std::vector<int>& cpus = cores();
    std::latch ready(static_cast<std::ptrdiff_t>(threads));
    std::atomic<bool> aborted{false};
    std::vector<std::jthread> team;
    team.reserve(threads);
    try {
        for (unsigned i = 0; i < threads; ++i) {
            team.emplace_back([&, i] {
                cpu_set_t one;
                CPU_ZERO(&one);
                CPU_SET(static_cast<std::size_t>(cpus[i % cpus.size()]), &one);
                pthread_setaffinity_np(pthread_self(), sizeof one, &one);  // if it fails, the thread runs anywhere
                ready.arrive_and_wait();
                if (!aborted.load(std::memory_order_acquire)) f(i);
            });
        }
    } catch (...) {
        aborted.store(true, std::memory_order_release);
        ready.count_down(static_cast<std::ptrdiff_t>(threads - team.size()));
        throw;
    }
}

Watchdog::Watchdog(std::string message, std::chrono::minutes limit) {
    thread_ = std::jthread([this, limit, message = std::move(message)](const std::stop_token& stop) {
        std::unique_lock lock(mutex_);
        if (wake_.wait_for(lock, stop, limit, [] { return false; }) || stop.stop_requested()) return;
        std::println("{}", message);
        std::fflush(nullptr);
        std::_Exit(EXIT_FAILURE);
    });
}

}  // namespace w38
