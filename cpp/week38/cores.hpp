// Week 38: threads on cores of their own (given).
#pragma once
#include <functional>
#include <vector>

namespace w38 {

// The CPUs that this program may use (taskset changes them): first one hardware
// thread of each core, then the second ones.
const std::vector<int>& cores();

// Runs f(0), ..., f(threads - 1) at the same time, thread i on cores()[i], and
// returns when all of them are done. The threads wait for each other at the start.
void on_cores(unsigned threads, const std::function<void(unsigned)>& f);

}  // namespace w38
