// Tests for week 34. Run the tests of one task with: ./w34_test -tc="task3*"
// Tasks 3 and 4 need AVX-512. Without it, run them under Intel SDE:
//   sde64 -- ./w34_test -tc="task3*"
#include <doctest/doctest.h>

#include <algorithm>
#include <bit>
#include <limits>
#include <random>
#include <string>
#include <vector>

#include "tasks.hpp"

using namespace w34;

namespace {

// 0 ... 70, and some larger sizes that are not multiples of a register.
std::vector<std::size_t> sizes() {
    std::vector<std::size_t> s;
    for (std::size_t n = 0; n <= 70; ++n) s.push_back(n);
    for (std::size_t n : {127, 128, 129, 255, 256, 257, 1000, 4099, 100003}) s.push_back(n);
    return s;
}

bool same_bits(std::span<const float> a, std::span<const float> b) {
    return std::ranges::equal(a, b, [](float x, float y) { return std::bit_cast<std::uint32_t>(x) == std::bit_cast<std::uint32_t>(y); });
}

bool is_hex_digit(unsigned char c) { return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F'); }

constexpr std::int32_t lowest = std::numeric_limits<std::int32_t>::min();
constexpr std::int32_t highest = std::numeric_limits<std::int32_t>::max();

Columns columns_of(std::span<const Order> orders) {
    Columns c;
    for (const Order& o : orders) {
        c.day.push_back(o.day);
        c.quantity.push_back(o.quantity);
        c.amount.push_back(o.amount);
    }
    return c;
}

struct Range {
    std::int32_t first, last, max_quantity;
};
// Day ranges and quantity limits for the queries: usual ones, empty ones and the limits of an int.
const std::vector<Range> ranges = {{90, 180, 24}, {0, 365, 51},   {0, 365, 1},   {100, 100, 51},   {200, 100, 51},      {364, 365, 51},
                                   {0, 1, 2},     {-5, 400, 100}, {lowest, highest, highest}, {lowest, 0, 51}, {highest, highest, 51},
                                   {17, 18, 26},  {0, 365, lowest}};

}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: count_bits") {
    std::mt19937_64 rng(341);
    for (std::size_t n : sizes()) {
        CAPTURE(n);
        std::vector<std::uint64_t> w(n + 1);  // exactly n words after the first: a read past the end is an error
        const auto words = std::span<const std::uint64_t>(w).subspan(1);

        for (auto& x : w) x = rng();
        CHECK(count_bits(words) == baseline::count_bits(words));

        std::ranges::fill(w, ~std::uint64_t{0});  // each bit is 1: the counters of a byte must not overflow
        CHECK(count_bits(words) == 64 * n);

        std::ranges::fill(w, 0);
        CHECK(count_bits(words) == 0);

        for (auto& x : w) x = std::uint64_t{1} << (rng() % 64);  // one bit in each word
        CHECK(count_bits(words) == n);

        for (auto& x : w) x = rng() & rng() & rng();  // few bits
        CHECK(count_bits(words) == baseline::count_bits(words));
    }
}

// ---------------------------------------------------------------- Task 2

TEST_CASE("task2: hex_decode of valid text") {
    std::mt19937_64 rng(342);
    const std::string digits = "0123456789abcdefABCDEF";
    for (std::size_t n : sizes()) {
        if (n > 5000) continue;
        CAPTURE(n);
        std::vector<char> text(2 * n);  // not a std::string: no byte after the last character
        for (char& c : text) c = digits[rng() % digits.size()];
        const std::string_view hex(text.data(), text.size());
        std::vector<std::uint8_t> got(n, 0xEE), want(n);

        REQUIRE(baseline::hex_decode(hex, want));
        CHECK(hex_decode(hex, got));
        CHECK(got == want);

        // The sizes must agree.
        std::vector<std::uint8_t> other(n + 1);
        CHECK_FALSE(hex_decode(hex, other));
        if (n > 0) {
            CHECK_FALSE(hex_decode(hex.substr(1), std::span(got).first(n - 1)));  // 2n - 1 characters
            CHECK_FALSE(hex_decode(hex, std::span(got).first(n - 1)));
        }
    }

    std::vector<std::uint8_t> out(8);
    CHECK(hex_decode("00ff10Ab7fC3e9D4", out));
    CHECK(out == std::vector<std::uint8_t>{0x00, 0xFF, 0x10, 0xAB, 0x7F, 0xC3, 0xE9, 0xD4});
}

TEST_CASE("task2: hex_decode finds each wrong character") {
    // Each of the 256 byte values at each position of a text of 76 characters
    // (32 + 32 for two registers, and 12 for the last bytes).
    const std::size_t n = 38;
    std::vector<char> text(2 * n);
    std::vector<std::uint8_t> got(n), want(n);
    bool ok = true;
    for (std::size_t pos = 0; pos < text.size() && ok; ++pos) {
        for (int c = 0; c < 256 && ok; ++c) {
            std::ranges::fill(text, '5');
            text[pos] = static_cast<char>(c);
            const std::string_view hex(text.data(), text.size());
            const bool valid = is_hex_digit(static_cast<unsigned char>(c));
            const bool result = hex_decode(hex, got);
            if (result != valid) {
                ok = false;
                FAIL_CHECK("the character with the value " << c << " at position " << pos << ": the result must be " << valid);
            } else if (valid) {
                baseline::hex_decode(hex, want);
                if (got != want) {
                    ok = false;
                    FAIL_CHECK("the character with the value " << c << " at position " << pos << " is decoded wrong");
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Task 3

TEST_CASE("task3: filter with AVX-512") {
    if (!has_avx512()) {
        MESSAGE("SKIPPED: no AVX-512 on this CPU. Run under Intel SDE: sde64 -- ./w34_test -tc=\"task3*\"");
        return;
    }
    std::mt19937_64 rng(343);
    for (std::size_t n : sizes()) {
        std::vector<std::int32_t> in(n);
        for (auto& v : in) v = static_cast<std::int32_t>(rng() % 101) - 50;
        if (n > 3) {
            in[0] = lowest;
            in[n / 2] = highest;
            in[n - 1] = lowest;
        }
        for (const std::pair<std::int32_t, std::int32_t>& range : std::vector<std::pair<std::int32_t, std::int32_t>>{
                 {-10, 10}, {-50, 51}, {0, 1}, {5, 5}, {10, -10}, {lowest, highest}, {lowest, lowest + 1}, {highest, highest},
                 {-1000, 1000}, {40, 1000}, {lowest, 0}}) {
            const std::int32_t first = range.first, last = range.second;
            CAPTURE(n);
            CAPTURE(first);
            CAPTURE(last);
            std::vector<std::int32_t> got(n + 16, 777), want(n + 16, 777);
            const std::size_t k_want = baseline::filter(in, first, last, want);
            const std::size_t k = filter(in, first, last, got);
            REQUIRE(k == k_want);
            CHECK(std::equal(got.begin(), got.begin() + static_cast<std::ptrdiff_t>(k), want.begin()));
        }
    }
}

// ---------------------------------------------------------------- Task 4

TEST_CASE("task4: expand with AVX-512") {
    if (!has_avx512()) {
        MESSAGE("SKIPPED: no AVX-512 on this CPU. Run under Intel SDE: sde64 -- ./w34_test -tc=\"task4*\"");
        return;
    }
    std::mt19937_64 rng(344);
    for (std::size_t n : sizes()) {
        for (int percent : {0, 100, 50, 90, 3}) {
            CAPTURE(n);
            CAPTURE(percent);
            std::vector<std::uint8_t> valid((n + 7) / 8);
            for (auto& byte : valid)
                for (int bit = 0; bit < 8; ++bit)
                    if (static_cast<int>(rng() % 100) < percent) byte = static_cast<std::uint8_t>(byte | (1u << bit));
            // The bits after row n - 1 in the last byte are not rows: the function must not use them.
            if (n % 8 != 0 && percent == 50) valid.back() = static_cast<std::uint8_t>(valid.back() | (0xFFu << (n % 8)));

            std::size_t ones = 0;
            for (std::size_t i = 0; i < n; ++i) ones += valid[i / 8] >> (i % 8) & 1;
            std::vector<std::int32_t> values(ones);  // exactly the values of the rows
            for (auto& v : values) v = static_cast<std::int32_t>(rng());

            std::vector<std::int32_t> got(n, 12345), want(n);
            baseline::expand(values, valid, -1, want);
            expand(values, valid, -1, got);
            CHECK(got == want);
        }
    }
}

// ---------------------------------------------------------------- Task 5

TEST_CASE("task5: decode a dictionary column") {
    std::mt19937_64 rng(345);
    for (std::size_t dict : {1, 2, 7, 256, 5000}) {
        std::vector<float> price(dict);  // exactly `dict` prices
        for (float& p : price) p = static_cast<float>(rng() % 100000) / 100.0f;

        for (std::size_t n : sizes()) {
            if (n > 5000) continue;
            CAPTURE(dict);
            CAPTURE(n);
            std::vector<std::uint32_t> codes(n);
            std::vector<float> quantity(n), got(n, -1.0f), want(n);
            for (auto& c : codes) c = static_cast<std::uint32_t>(rng() % dict);
            for (float& q : quantity) q = static_cast<float>(rng() % 1000) / 8.0f;

            REQUIRE(baseline::decode(codes, quantity, price, want));
            CHECK(decode(codes, quantity, price, got));
            CHECK(same_bits(got, want));

            // One wrong code at each of some positions: the result is false.
            for (std::size_t pos : {std::size_t{0}, n / 3, n / 2, n - 1}) {
                if (n == 0) break;
                for (std::uint32_t bad : {static_cast<std::uint32_t>(dict), static_cast<std::uint32_t>(dict) + 1, 0x7FFF'FFFFu,
                                          0x8000'0000u, 0xFFFF'FFFFu}) {
                    const std::uint32_t saved = codes[pos];
                    codes[pos] = bad;
                    CAPTURE(pos);
                    CAPTURE(bad);
                    CHECK_FALSE(decode(codes, quantity, price, got));
                    codes[pos] = saved;
                }
            }
        }
    }
    CHECK(decode({}, {}, {}, {}));  // no codes and no prices
}

// ---------------------------------------------------------------- Task 6

TEST_CASE("task6: to_columns") {
    for (std::size_t n : sizes()) {
        if (n > 5000) continue;
        CAPTURE(n);
        const std::vector<Order> orders = make_orders(n, 346 + n);
        CHECK(to_columns(orders) == columns_of(orders));
    }
}

TEST_CASE("task6: query on the columns") {
    for (std::size_t n : sizes()) {
        const std::vector<Order> orders = make_orders(n, 3460 + n);
        const Columns columns = columns_of(orders);
        for (const Range& r : ranges) {
            CAPTURE(n);
            CAPTURE(r.first);
            CAPTURE(r.last);
            CAPTURE(r.max_quantity);
            CHECK(query(columns, r.first, r.last, r.max_quantity) == baseline::query(orders, r.first, r.last, r.max_quantity));
        }
    }
    // Values at the limits of an int in the columns.
    Columns edge;
    for (std::int32_t v : {lowest, lowest + 1, -1, 0, 1, highest - 1, highest, lowest, highest, 0, 5, lowest, highest, 7, -7, highest, lowest}) {
        edge.day.push_back(v);
        edge.quantity.push_back(~v);
        edge.amount.push_back(v);
    }
    std::vector<Order> same;
    for (std::size_t i = 0; i < edge.day.size(); ++i) same.push_back({edge.day[i], edge.quantity[i], edge.amount[i], 0, 0, 0});
    for (const Range& r : ranges) CHECK(query(edge, r.first, r.last, r.max_quantity) == baseline::query(same, r.first, r.last, r.max_quantity));
}

// ---------------------------------------------------------------- Task 7

TEST_CASE("task7: min_max with std::simd") {
    if (!has_std_simd()) {
        MESSAGE("SKIPPED: this compiler has no <simd>. Use GCC 16.");
        return;
    }
    constexpr float inf = std::numeric_limits<float>::infinity();
    CHECK(min_max({}) == MinMax{inf, -inf});

    std::mt19937_64 rng(347);
    for (std::size_t n : sizes()) {
        if (n == 0) continue;
        CAPTURE(n);
        std::vector<float> v(n + 1);  // exactly n values after the first
        const auto x = std::span<const float>(v).subspan(1);
        for (float& f : v) f = static_cast<float>(static_cast<int>(rng() % 2'000'001) - 1'000'000) / 16.0f;
        CHECK(min_max(x) == baseline::min_max(x));

        // The smallest and the largest value at each of some positions.
        for (std::size_t pos : {std::size_t{1}, 1 + n / 2, n}) {
            const float saved = v[pos];
            v[pos] = -3e6f;
            CHECK(min_max(x).min == -3e6f);
            v[pos] = 3e6f;
            CHECK(min_max(x).max == 3e6f);
            v[pos] = saved;
        }

        // Only positive values, and only negative values: an accumulator that
        // starts at 0, or zeros from a partial load, give a wrong result.
        for (float& f : v) f = 1.0f + static_cast<float>(rng() % 1000);
        CHECK(min_max(x) == baseline::min_max(x));
        for (float& f : v) f = -1.0f - static_cast<float>(rng() % 1000);
        CHECK(min_max(x) == baseline::min_max(x));

        std::ranges::fill(v, 2.5f);
        CHECK(min_max(x) == MinMax{2.5f, 2.5f});
    }
    const std::vector<float> limits = {inf, 1.0f, -inf, 2.0f};
    CHECK(min_max(limits) == MinMax{-inf, inf});
}

// ---------------------------------------------------------------- Task 8

TEST_CASE("task8: the query with std::simd") {
    if (!has_std_simd()) {
        MESSAGE("SKIPPED: this compiler has no <simd>. Use GCC 16.");
        return;
    }
    for (std::size_t n : sizes()) {
        const std::vector<Order> orders = make_orders(n, 3480 + n);
        const Columns columns = columns_of(orders);
        for (const Range& r : ranges) {
            CAPTURE(n);
            CAPTURE(r.first);
            CAPTURE(r.last);
            CAPTURE(r.max_quantity);
            CHECK(query_simd(columns, r.first, r.last, r.max_quantity) == baseline::query(orders, r.first, r.last, r.max_quantity));
        }
    }
}
