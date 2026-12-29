// Week 40: what the threads of this program do: how long they are on a core, how
// long they are ready but have no core, and how often they go to sleep. The
// numbers come from the scheduler of Linux (/proc/self/task). This file is given.
#pragma once
#include <cstdint>
#include <map>
#include <string>
#include <vector>

namespace w40 {

struct ThreadUsage {
    std::string name;
    bool caller = false;     // the thread that asks. In w40_bench it is the client
    double on_core = 0;      // the part of the time on a core: the utilization
    double ready = 0;        // the part of the time ready, but without a core: the saturation of the cores
    double sleeps = 0;       // how often it went to sleep, in a second (voluntary context switches)
    double interrupted = 0;  // how often it lost its core, in a second (involuntary context switches)
};

class UsageMeter {
public:
    UsageMeter();                                           // the measurement starts
    [[nodiscard]] std::vector<ThreadUsage> threads() const; // the threads that exist now, since the start
    [[nodiscard]] static int count_threads();               // of this process, now

private:
    struct Counters {
        std::string name;
        std::uint64_t on_core = 0, ready = 0, sleeps = 0, interrupted = 0;
    };
    static std::map<int, Counters> read_all();
    std::uint64_t start_;
    std::map<int, Counters> before_;
};

// A table for the terminal: one line for each thread, equal names together.
[[nodiscard]] std::string usage_table(const std::vector<ThreadUsage>& threads);

}  // namespace w40
