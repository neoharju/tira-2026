// Helpers for the tests of Parts I and II.
#pragma once
#include <doctest/doctest.h>

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <format>
#include <print>
#include <random>
#include <string>
#include <string_view>
#include <vector>

// When a test fails, doctest prints the values that are not equal. This lets it
// print vectors, pairs, maps and everything else that std::println can print.
namespace doctest {
template <class T>
    requires(std::formattable<T, char> && !std::is_arithmetic_v<T> && !std::is_convertible_v<T, std::string_view>)
struct StringMaker<T> {
    static String convert(const T& value) {
        std::string text = std::format("{}", value);
        if (text.size() > 300) text = text.substr(0, 300) + " ...";
        return String(text.c_str());
    }
};
}  // namespace doctest

namespace tira {

// Random inputs. The same seed gives the same numbers on every computer.
class Random {
public:
    explicit Random(std::uint64_t seed) : engine_(seed) {}

    // A number from low to high. Both ends are possible.
    std::int64_t number(std::int64_t low, std::int64_t high) {
        return low + static_cast<std::int64_t>(engine_() % static_cast<std::uint64_t>(high - low + 1));
    }

    std::vector<int> numbers(std::size_t n, int low, int high) {
        std::vector<int> result(n);
        for (int& x : result) x = static_cast<int>(number(low, high));
        return result;
    }

    // A text of n characters from `letters`.
    std::string text(std::size_t n, std::string_view letters) {
        std::string result(n, ' ');
        for (char& c : result) c = letters[static_cast<std::size_t>(number(0, static_cast<std::int64_t>(letters.size()) - 1))];
        return result;
    }

    // The numbers from first to first + n - 1 in a random order.
    std::vector<int> permutation(int n, int first = 0) {
        std::vector<int> result(static_cast<std::size_t>(n));
        for (int i = 0; i < n; i++) result[static_cast<std::size_t>(i)] = first + i;
        shuffle(result);
        return result;
    }

    template <class T>
    void shuffle(std::vector<T>& values) {
        for (std::size_t i = values.size(); i > 1; i--) {
            std::swap(values[i - 1], values[static_cast<std::size_t>(number(0, static_cast<std::int64_t>(i) - 1))]);
        }
    }

private:
    std::mt19937_64 engine_;
};

// Call this before a test with a large input. A slow function stays in the test
// until the time limit stops the program, and then this is the last line of the output.
inline void large_input(std::string_view what) {
    std::println("A large input: {}. If the output ends here, your code is too slow for it.", what);
    std::fflush(stdout);
}

// How much memory a function takes with new, for example inside of a std::vector.
struct Memory {
    std::size_t peak = 0;         // the most bytes at the same time
    std::size_t total = 0;        // all bytes together
    std::size_t allocations = 0;  // the number of blocks
};
void start_counting_memory();  // memory.cpp
Memory stop_counting_memory();

template <class F>
Memory memory_of(F f) {
    start_counting_memory();
    f();
    return stop_counting_memory();
}

}  // namespace tira
