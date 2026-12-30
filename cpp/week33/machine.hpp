// Week 33: what the benchmarks must know about the machine. This file is given
// (you do not need to change it).
#pragma once
#include <cstdint>
#include <string>

namespace w33 {

// The time of std::chrono::steady_clock in seconds. Use it as the clock of measure().
[[nodiscard]] double steady_now();

// A chain of n multiplications. Each one must wait for the result of the one
// before it, and a multiplication of 64-bit integers has a latency of 3 cycles
// on each x86 CPU of the last 15 years. Thus the chain takes 3 * n cycles.
[[nodiscard]] std::uint64_t multiply_chain(std::uint64_t n, std::uint64_t x);

// The clock speed of the core at this moment, in GHz, measured with
// multiply_chain. It needs no hardware counter, so it works in a virtual
// machine too. Turbo and the frequency governor change the result.
[[nodiscard]] double core_ghz();

// Some lines of text about the things that add noise to a measurement: the
// CPUs that this process can use, the other hardware thread of this core, the
// frequency governor, turbo, and transparent huge pages. A setting that the
// system does not show (in most virtual machines) is "not visible".
[[nodiscard]] std::string machine_report();

}  // namespace w33
