// Tests for week 34. Run the tests of one task with: ./w34_test -tc="task3*"
// Tasks 3 and 4 need AVX-512. Without it, run them under Intel SDE:
//   sde64 -- ./w34_test -tc="task3*"
//
// The arrays of tasks 1 to 5 and 7 end directly before a page that the program
// cannot read or write (Guarded, below). A load or a store after the end stops
// the program, in each preset. AddressSanitizer alone does not find it: GCC 16.2
// does not check masked loads and stores, expand, compress and gathers.
#include <doctest/doctest.h>
#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <bit>
#include <cstddef>
#include <limits>
#include <memory>
#include <new>
#include <random>
#include <string>
#include <vector>

#include "tasks.hpp"

using namespace w34;

namespace {

// An array of n values whose last value is directly before a page without
// access. It converts to std::span like a std::vector.
template <class T>
class Guarded {
public:
    explicit Guarded(std::size_t n, T value = T{}) : n_(n) {
        const auto page = static_cast<std::size_t>(sysconf(_SC_PAGESIZE));
        bytes_ = (n * sizeof(T) + page - 1) / page * page + page;
        void* p = mmap(nullptr, bytes_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (p == MAP_FAILED) throw std::bad_alloc();
        base_ = static_cast<std::byte*>(p);
        if (mprotect(base_ + bytes_ - page, page, PROT_NONE) != 0) {
            munmap(base_, bytes_);
            throw std::bad_alloc();
        }
        const std::size_t byte_offset = bytes_ - page - n * sizeof(T);
        data_ = reinterpret_cast<T*>(base_ + byte_offset);
        std::uninitialized_fill_n(data_, n, value);
    }
    ~Guarded() { munmap(base_, bytes_); }
    Guarded(const Guarded&) = delete;
    Guarded& operator=(const Guarded&) = delete;

    std::size_t size() const { return n_; }
    T* data() { return data_; }
    const T* data() const { return data_; }
    T* begin() { return data_; }
    T* end() { return data_ + n_; }
    const T* begin() const { return data_; }
    const T* end() const { return data_ + n_; }
    T& operator[](std::size_t i) { return data_[i]; }

private:
    std::size_t n_, bytes_ = 0;
    std::byte* base_ = nullptr;
    T* data_ = nullptr;
};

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

using QueryFn = std::int64_t (*)(const Columns&, std::int32_t, std::int32_t, std::int32_t);

// The tests of the queries of tasks 6 and 8: the result must be the result of
// the baseline on the array of structs.
void check_query(QueryFn query_fn, std::uint64_t seed) {
    for (std::size_t n : sizes()) {
        const std::vector<Order> orders = make_orders(n, seed + n);
        const Columns columns = columns_of(orders);
        for (const Range& r : ranges) {
            CAPTURE(n);
            CAPTURE(r.first);
            CAPTURE(r.last);
            CAPTURE(r.max_quantity);
            CHECK(query_fn(columns, r.first, r.last, r.max_quantity) == baseline::query(orders, r.first, r.last, r.max_quantity));
        }
    }

    const auto check_columns = [&](const Columns& c) {
        std::vector<Order> same;
        for (std::size_t i = 0; i < c.day.size(); ++i) same.push_back({c.day[i], c.quantity[i], c.amount[i], 0, 0, 0});
        for (const Range& r : ranges) {
            CAPTURE(c.day.size());
            CAPTURE(r.first);
            CAPTURE(r.last);
            CAPTURE(r.max_quantity);
            CHECK(query_fn(c, r.first, r.last, r.max_quantity) == baseline::query(same, r.first, r.last, r.max_quantity));
        }
    };

    // Values at the limits of an int in the columns.
    Columns edge;
    for (std::int32_t v : {lowest, lowest + 1, -1, 0, 1, highest - 1, highest, lowest, highest, 0, 5, lowest, highest, 7, -7, highest, lowest}) {
        edge.day.push_back(v);
        edge.quantity.push_back(~v);
        edge.amount.push_back(v);
    }
    check_columns(edge);

    // The largest and the smallest amount in each row: a sum in lanes of 32 bits
    // overflows for each width of a register, and negative amounts need a sign extension.
    for (std::int32_t a : {highest, lowest}) {
        Columns large;
        for (std::int32_t i = 0; i < 200; ++i) {
            large.day.push_back(i % 365);
            large.quantity.push_back(1);
            large.amount.push_back(a);
        }
        check_columns(large);
    }
}

}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: count_bits") {
    std::mt19937_64 rng(341);
    for (std::size_t n : sizes()) {
        CAPTURE(n);
        Guarded<std::uint64_t> w(n + 1);  // exactly n words after the first: a read past the end stops the program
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
        Guarded<char> text(2 * n);  // no byte after the last character
        for (char& c : text) c = digits[rng() % digits.size()];
        const std::string_view hex(text.data(), text.size());
        Guarded<std::uint8_t> got(n, 0xEE);
        std::vector<std::uint8_t> want(n);

        REQUIRE(baseline::hex_decode(hex, want));
        CHECK(hex_decode(hex, got));
        CHECK(std::ranges::equal(got, want));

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
    Guarded<char> text(2 * n);
    Guarded<std::uint8_t> got(n);
    std::vector<std::uint8_t> want(n);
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
                if (!std::ranges::equal(got, want)) {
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
        Guarded<std::int32_t> in(n);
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
            Guarded<std::int32_t> got(n + 16, 777);  // exactly the promised room: a write after it stops the program
            std::vector<std::int32_t> want(n + 16, 777);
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
            Guarded<std::uint8_t> valid((n + 7) / 8);
            for (auto& byte : valid)
                for (int bit = 0; bit < 8; ++bit)
                    if (static_cast<int>(rng() % 100) < percent) byte = static_cast<std::uint8_t>(byte | (1u << bit));
            // The bits after row n - 1 in the last byte are not rows: the function must not use them.
            if (n % 8 != 0 && percent == 50) {
                std::uint8_t& back = valid[valid.size() - 1];
                back = static_cast<std::uint8_t>(back | (0xFFu << (n % 8)));
            }

            std::size_t ones = 0;
            for (std::size_t i = 0; i < n; ++i) ones += valid[i / 8] >> (i % 8) & 1;
            Guarded<std::int32_t> values(ones);  // exactly the values of the rows: a read of one more stops the program
            for (auto& v : values) v = static_cast<std::int32_t>(rng());

            Guarded<std::int32_t> got(n, 12345);
            std::vector<std::int32_t> want(n);
            baseline::expand(values, valid, -1, want);
            expand(values, valid, -1, got);
            CHECK(std::ranges::equal(got, want));
        }
    }
}

// ---------------------------------------------------------------- Task 5

TEST_CASE("task5: decode a dictionary column") {
    std::mt19937_64 rng(345);
    for (std::size_t dict : {1, 2, 7, 256, 5000}) {
        Guarded<float> price(dict);  // exactly `dict` prices: a read after the last one stops the program, also from a gather
        for (float& p : price) p = static_cast<float>(rng() % 100000) / 100.0f;

        for (std::size_t n : sizes()) {
            if (n > 5000) continue;
            CAPTURE(dict);
            CAPTURE(n);
            Guarded<std::uint32_t> codes(n);
            Guarded<float> quantity(n), got(n, -1.0f);
            std::vector<float> want(n);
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

TEST_CASE("task6: query on the columns") { check_query(query, 3460); }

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
        Guarded<float> v(n + 1);  // exactly n values after the first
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
    check_query(query_simd, 3480);
}
