// Week 40: a small sampling profiler for the threads of this program. This file
// is given, and the bonus section of the chapter explains it.
//
// Each thread gets a timer that sends it a signal some hundred times in a second.
// The signal handler writes down the call stack of the thread at this moment. A
// function that is in many of the stacks takes much of the time.
//
//   Clock::cpu   the timer runs while the thread is on a core. The stacks show
//                what the cores do, as `perf record` does.
//   Clock::wall  the timer always runs. The stacks also show where the threads
//                WAIT: for a lock, for the queue, for the disk.
//
// It needs no special rights, so it also works where `perf` is not allowed.
#pragma once
#include <ctime>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace w40 {

enum class Clock { cpu, wall };

class Profiler {
public:
    // Starts a timer for each thread that exists now. Only one profiler can run at a time.
    explicit Profiler(Clock clock, int samples_per_second = 250);
    ~Profiler();
    Profiler(const Profiler&) = delete;
    Profiler& operator=(const Profiler&) = delete;

    // Stops the timers. Returns the stacks with the number of their samples, most
    // samples first, as "thread;outer function;...;inner function". This is the
    // folded format of flamegraph.pl and speedscope.app.
    std::vector<std::pair<std::string, std::size_t>> stop();

private:
    void stop_timers() noexcept;
    void disarm() noexcept;

    std::vector<std::pair<int, std::string>> threads_;  // the number and the name of each thread
    std::vector<timer_t> timers_;
    bool running_ = false;
};

// The functions with the most samples: `self` counts the samples in the function
// itself, `total` also the ones in functions that it called.
[[nodiscard]] std::string profile_table(const std::vector<std::pair<std::string, std::size_t>>& stacks, std::size_t lines = 12);

}  // namespace w40
