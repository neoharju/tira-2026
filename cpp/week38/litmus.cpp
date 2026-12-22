// Week 38: the puzzle at the start of the chapter, on your own machine (given).
//
//   thread A:  x = 1;  read y        thread B:  y = 1;  read x
//
// In every interleaving of these four lines, at least one thread reads 1. This
// program runs them a million times on two cores and counts. How often both threads
// read 0 depends on the CPU, and also on what else the machine does.
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <print>
#include <vector>

#include "cores.hpp"
#include "env.hpp"

namespace {

constexpr std::uint32_t rounds = 1'000'000;

struct Shared {
    alignas(w38::cache_line) std::atomic<std::uint32_t> x{0};
    alignas(w38::cache_line) std::atomic<std::uint32_t> y{0};
    alignas(w38::cache_line) std::atomic<std::uint32_t> ready{0};  // the last round for which thread 1 is ready
    alignas(w38::cache_line) std::atomic<std::uint64_t> start{0};  // when both threads begin with the round
};

// The time stamp counter of the CPU. All cores have the same one.
std::uint64_t cycles() { return __rdtsc(); }

// "1" is the number of the round, and "0" is any smaller number. So nobody has to set
// the variables back between two rounds.
template <std::memory_order store, std::memory_order load>
void run(const char* name) {
    Shared s;
    std::vector<char> saw[2] = {std::vector<char>(rounds + 1), std::vector<char>(rounds + 1)};
    w38::on_cores(2, [&](unsigned me) {
        std::atomic<std::uint32_t>& mine = me == 0 ? s.x : s.y;
        std::atomic<std::uint32_t>& other = me == 0 ? s.y : s.x;
        std::vector<char>& result = saw[me];
        std::uint64_t start = 0;
        for (std::uint32_t round = 1; round <= rounds; ++round) {
            // Thread 0 says when to begin: a little later than now. So the two threads
            // begin at almost the same time, although a message between them is slow.
            if (me == 0) {
                while (s.ready.load(std::memory_order_acquire) < round) {}
                start = cycles() + 1000;
                s.start.store(start, std::memory_order_release);
            } else {
                s.ready.store(round, std::memory_order_release);
                const std::uint64_t last = start;
                while ((start = s.start.load(std::memory_order_acquire)) == last) {}
            }
            while (cycles() < start) {}

            mine.store(round, store);
            result[round] = other.load(load) >= round;
        }
    });
    std::size_t count[3] = {};
    for (std::uint32_t round = 1; round <= rounds; ++round) ++count[saw[0][round] + saw[1][round]];
    std::println("{:<34} {:>12} {:>12} {:>12}", name, count[0], count[1], count[2]);
}

}  // namespace

int main() {
    if (w38::cores().size() < 2) {
        std::println("this program needs two cores");
        return 1;
    }
    std::println("a million rounds on the CPUs {} and {}", w38::cores()[0], w38::cores()[1]);
    std::println("{:<34} {:>12} {:>12} {:>12}", "how many threads read 1:", "none", "one", "both");
    using enum std::memory_order;
    run<relaxed, relaxed>("relaxed");
    run<release, acquire>("release and acquire");
    run<seq_cst, seq_cst>("seq_cst");
}
