// Week 38: threads on cores of their own, and threads that wait (given).
#pragma once
#include <chrono>
#include <condition_variable>
#include <functional>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "env.hpp"

namespace w38 {

// The CPUs that this program may use (taskset changes them): first one hardware
// thread of each core, then the second ones.
[[nodiscard]] const std::vector<int>& cores();

// Runs f(0), ..., f(threads - 1) at the same time, thread i on cores()[i], and
// returns when all of them are done. The threads wait for each other at the start.
void on_cores(unsigned threads, const std::function<void(unsigned)>& f);

// For a loop that waits for another thread: mostly it looks again soon, and from time
// to time it lets another thread have the core.
inline void wait_a_little(int& rounds) {
    if (++rounds % 64 == 0) std::this_thread::yield();
    else Real::pause();
}

// Stops the program with a message if the object lives too long. A lost value or a
// lost wake-up would let a test or a benchmark wait forever.
class Watchdog {
public:
    explicit Watchdog(std::string message, std::chrono::minutes limit = std::chrono::minutes(4));

private:
    std::mutex mutex_;
    std::condition_variable_any wake_;
    std::jthread thread_;
};

}  // namespace w38
