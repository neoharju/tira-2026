// Helpers for the tests of Parts I and II.
#pragma once
#include "memory.hpp"

#include <doctest/doctest.h>

#include <algorithm>
#include <cassert>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <format>
#include <limits>
#include <print>
#include <random>
#include <stdexcept>
#include <string>
#include <string_view>
#include <type_traits>
#include <vector>

// When a test fails, doctest prints the values that are not equal. This lets it
// print vectors, pairs, maps and everything else that std::println can print.
namespace doctest {
template <class T>
    requires(std::formattable<T, char> && !std::is_arithmetic_v<T> && !std::is_convertible_v<T, std::string_view>)
struct StringMaker<T> {
    static String convert(const T& value) {
        std::string text = std::format("{}", value);
        if (text.size() > 300) {
            std::size_t cut = 300;
            // Back up past UTF-8 continuation bytes so truncation never splits a code point.
            while (cut > 0 && (static_cast<unsigned char>(text[cut]) & 0xC0u) == 0x80u) --cut;
            text.resize(cut);
            text += " ...";
        }
        return String(text.data(), static_cast<unsigned>(text.size()));
    }
};
}  // namespace doctest

namespace tira {

// Random inputs. The same seed gives the same numbers on every computer.
class Random {
public:
    explicit Random(std::uint64_t seed) : engine_(seed) {}

    // A number from low to high. Both ends are possible.
    [[nodiscard]] std::int64_t number(std::int64_t low, std::int64_t high) {
        if (low > high) throw std::invalid_argument("Random::number: low must be <= high");
        const std::uint64_t span = static_cast<std::uint64_t>(high) - static_cast<std::uint64_t>(low);
        if (span == std::numeric_limits<std::uint64_t>::max()) {
            return static_cast<std::int64_t>(engine_());
        }
        const std::uint64_t offset = engine_() % (span + 1);
        return static_cast<std::int64_t>(static_cast<std::uint64_t>(low) + offset);
    }

    [[nodiscard]] std::vector<int> numbers(std::size_t n, int low, int high) {
        if (low > high) throw std::invalid_argument("Random::numbers: low must be <= high");
        std::vector<int> result(n);
        for (int& x : result) x = static_cast<int>(number(low, high));
        return result;
    }

    // A text of n characters from `letters`.
    [[nodiscard]] std::string text(std::size_t n, std::string_view letters) {
        if (n == 0) return {};
        if (letters.empty()) throw std::invalid_argument("Random::text: letters must not be empty");
        std::string result(n, ' ');
        const auto last = static_cast<std::int64_t>(letters.size() - 1);
        for (char& c : result) c = letters[static_cast<std::size_t>(number(0, last))];
        return result;
    }

    // The numbers from first to first + n - 1 in a random order.
    [[nodiscard]] std::vector<int> permutation(int n, int first = 0) {
        if (n < 0) throw std::invalid_argument("Random::permutation: n must be non-negative");
        if (n == 0) return {};
        if (first > std::numeric_limits<int>::max() - (n - 1)) {
            throw std::overflow_error("Random::permutation: first + n - 1 overflows int");
        }
        std::vector<int> result(static_cast<std::size_t>(n));
        for (int i = 0; i < n; i++) result[static_cast<std::size_t>(i)] = first + i;
        shuffle(result);
        return result;
    }

    template <class T>
    void shuffle(std::vector<T>& values) {
        for (std::size_t i = values.size(); i > 1; i--) {
            std::swap(values[i - 1], values[static_cast<std::size_t>(number(0, static_cast<std::int64_t>(i - 1)))]);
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

}  // namespace tira
