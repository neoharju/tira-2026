// Week 35: inputs for the tests and the benchmarks. This file is given (you do
// not need to change it).
#pragma once
#include <array>
#include <cstddef>
#include <cstdint>
#include <string_view>
#include <vector>

namespace w35 {

// Fast random numbers for large inputs (xorshift64*).
struct Random {
    std::uint64_t s;
    explicit Random(std::uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ULL + 0x632BE59BD9B4E019ULL) {}
    std::uint64_t operator()() {
        s ^= s >> 12;
        s ^= s << 25;
        s ^= s >> 27;
        return s * 0x2545F4914F6CDD1DULL;
    }
    // A number in [0, bound), for bound > 0.
    [[nodiscard]] std::uint64_t below(std::uint64_t bound) { return (*this)() % bound; }
};

// The sequences of values that sort functions meet in practice, and some that
// make a simple quicksort slow.
enum class Pattern {
    random,        // all values of the type
    sorted,        // from the smallest to the largest
    reversed,      // from the largest to the smallest
    equal,         // all values the same
    few,           // only 4 different values
    organ_pipe,    // up, then down: 0 1 2 ... m ... 2 1 0
    sawtooth,      // sorted runs of 1000 values
    almost_sorted, // sorted, then 1 % of the values swapped with a random other value
    median_killer, // the input of Musser (1997) that makes a median-of-3 quicksort quadratic
};

inline constexpr std::array<Pattern, 9> all_patterns = {Pattern::random,     Pattern::sorted,   Pattern::reversed,      Pattern::equal,        Pattern::few,
                                                        Pattern::organ_pipe, Pattern::sawtooth, Pattern::almost_sorted, Pattern::median_killer};

[[nodiscard]] std::string_view name(Pattern p);

// n values with the pattern p. Random values use all 32 bits.
[[nodiscard]] std::vector<std::int32_t> make_ints(std::size_t n, Pattern p, std::uint64_t seed);

}  // namespace w35
