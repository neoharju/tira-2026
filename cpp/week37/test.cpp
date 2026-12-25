// Tests for week 37. Run the tests of one task with: ./w37_test -tc="task3*"
// Task 8 uses threads: run its tests in the tsan preset too.
//
// The input of a parser comes from outside, so most of these tests give a function
// something wrong. Many texts end directly before a page that the program cannot
// read (Guarded, below), and some begin directly after one. A load outside the text
// stops the program, in each preset.
#include <doctest/doctest.h>
#include <omp.h>
#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <bit>
#include <charconv>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <memory>
#include <new>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "fsst.hpp"
#include "lz4.hpp"
#include "powers.hpp"
#include "tasks.hpp"
#include "utf8.hpp"

using namespace w37;
using namespace std::string_view_literals;

namespace {

#ifdef __OPTIMIZE__
constexpr bool optimized = true;
#else
constexpr bool optimized = false;  // the debug build is slow: it runs fewer random tests
#endif

enum class Side { end, begin };

// An array of n values with a page without access next to it: directly after the
// last value (Side::end), or directly before the first one (Side::begin).
template <class T>
class Guarded {
public:
    explicit Guarded(std::size_t n, Side side = Side::end) : n_(n) {
        const auto page = static_cast<std::size_t>(sysconf(_SC_PAGESIZE));
        const std::size_t data_bytes = (n * sizeof(T) + page - 1) / page * page;
        bytes_ = data_bytes + 2 * page;
        void* p = mmap(nullptr, bytes_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (p == MAP_FAILED) throw std::bad_alloc();
        base_ = static_cast<std::byte*>(p);
        if (mprotect(base_, page, PROT_NONE) != 0 || mprotect(base_ + page + data_bytes, page, PROT_NONE) != 0) {
            munmap(base_, bytes_);
            throw std::bad_alloc();
        }
        const std::size_t byte_offset = side == Side::begin ? page : page + data_bytes - n * sizeof(T);
        data_ = reinterpret_cast<T*>(base_ + byte_offset);
        std::uninitialized_value_construct_n(data_, n);
    }
    template <class Range>
    static Guarded copy(const Range& values, Side side = Side::end) {
        return Guarded(values, side, 0);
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
    template <class Range>
    Guarded(const Range& values, Side side, int) : Guarded(std::size(values), side) {
        std::copy(std::begin(values), std::end(values), data_);
    }
    std::size_t n_, bytes_ = 0;
    std::byte* base_ = nullptr;
    T* data_ = nullptr;
};

std::string_view view(const Guarded<char>& g) { return {g.data(), g.size()}; }

// A text of n characters of `letters`, all equally often.
std::string random_text(std::size_t n, std::string_view letters, Random& rng) {
    std::string s(n, ' ');
    for (char& c : s) c = letters[rng.below(letters.size())];
    return s;
}

std::vector<std::size_t> text_sizes() {
    std::vector<std::size_t> s;
    for (std::size_t n = 0; n <= 200; ++n) s.push_back(n);
    for (std::size_t n : {255, 256, 257, 1000, 4096, 10'001}) s.push_back(n);
    return s;
}

template <class F>
void with_thread_counts(F f) {
    const int saved = omp_get_max_threads();
    for (int t : {1, 2, 3, 4, 7}) {
        omp_set_num_threads(t);
        CAPTURE(t);
        f();
    }
    omp_set_num_threads(saved);
}

}  // namespace

// ---------------------------------------------------------------- Task 1

namespace {

using Positions = std::vector<std::uint32_t>;

struct CsvResult {
    Positions positions;
    bool inside;
    friend bool operator==(const CsvResult&, const CsvResult&) = default;
};

template <class F>
CsvResult run_csv(F f, std::string_view text, bool inside) {
    Guarded<std::uint32_t> out(text.size());  // the output has exactly the promised room
    const CsvIndex r = f(text, inside, std::span(out.data(), out.size()));
    REQUIRE(r.separators <= text.size());
    return {Positions(out.begin(), out.begin() + r.separators), r.inside_quotes};
}

void check_csv(std::string_view text) {
    CAPTURE(text);
    const auto g = Guarded<char>::copy(text);
    for (bool inside : {false, true}) {
        CAPTURE(inside);
        const CsvResult got = run_csv(csv_index, view(g), inside), want = run_csv(baseline::csv_index, view(g), inside);
        CHECK(got.positions == want.positions);
        CHECK(got.inside == want.inside);
    }
}

}  // namespace

TEST_CASE("task1: csv_index of small texts") {
    CHECK(run_csv(csv_index, "", false) == CsvResult{{}, false});
    CHECK(run_csv(csv_index, "", true) == CsvResult{{}, true});
    CHECK(run_csv(csv_index, "a,b\n", false) == CsvResult{{1, 3}, false});
    CHECK(run_csv(csv_index, "\"a,b\",c\n", false) == CsvResult{{5, 7}, false});
    CHECK(run_csv(csv_index, "\"a\"\",\"\"b\",c\n", false) == CsvResult{{9, 11}, false});  // "a"",""b" is one field
    CHECK(run_csv(csv_index, "x\n,\"\n", true) == CsvResult{{4}, false});
    CHECK(run_csv(csv_index, "a,\"b,c\n", false) == CsvResult{{1}, true});  // a quote without a partner
}

TEST_CASE("task1: csv_index of random texts, all sizes") {
    Random rng(371);
    for (std::size_t n : text_sizes())
        for (std::string_view letters : {"\",\nab", "aaaaaaaaaaaaaaaa\",\n", ",,,,,,,,\"", ",\n", "\"", "a"}) check_csv(random_text(n, letters, rng));
}

TEST_CASE("task1: only commas and newlines are separators") {
    for (int c = 0; c < 256; ++c) {
        std::string text(130, 'x');
        for (std::size_t i = 0; i < text.size(); i += 3) text[i] = static_cast<char>(c);
        check_csv(text);
    }
}

TEST_CASE("task1: a text in two pieces, cut at each place") {
    Random rng(3712);
    const std::string text = random_text(300, "\",\nabcde", rng);
    const CsvResult whole = run_csv(baseline::csv_index, text, false);
    for (std::size_t cut = 0; cut <= text.size(); ++cut) {
        CAPTURE(cut);
        CsvResult a = run_csv(csv_index, std::string_view(text).substr(0, cut), false);
        const CsvResult b = run_csv(csv_index, std::string_view(text).substr(cut), a.inside);
        for (const std::uint32_t p : b.positions) a.positions.push_back(p + static_cast<std::uint32_t>(cut));
        a.inside = b.inside;
        CHECK(a == whole);
    }
}

// ---------------------------------------------------------------- Task 2

namespace {

struct MaskResult {
    std::vector<std::uint64_t> mask;
    bool complete;
};

template <class F>
MaskResult run_mask(F f, std::string_view json) {
    Guarded<std::uint64_t> mask((json.size() + 63) / 64);
    const bool complete = f(json, std::span(mask.data(), mask.size()));
    return {std::vector<std::uint64_t>(mask.begin(), mask.end()), complete};
}

// The mask as text: '#' for a byte inside a string.
std::string picture(std::string_view json) {
    const MaskResult r = run_mask(string_mask, json);
    std::string s;
    for (std::size_t i = 0; i < json.size(); ++i) s += r.mask[i / 64] >> (i % 64) & 1 ? '#' : '.';
    return s + (r.complete ? "" : "!");
}

void check_mask(std::string_view json) {
    CAPTURE(json);
    const auto g = Guarded<char>::copy(json);
    const MaskResult got = run_mask(string_mask, view(g)), want = run_mask(baseline::string_mask, view(g));
    CHECK(got.mask == want.mask);
    CHECK(got.complete == want.complete);
}

}  // namespace

TEST_CASE("task2: string_mask of small texts") {
    CHECK(picture("") == "");
    CHECK(picture(R"({"a":1})") == ".##....");
    CHECK(picture(R"({"a\"b":1})") == ".#####....");
    CHECK(picture(R"({"a\\":1})") == ".####....");       // two backslashes: the quote ends the string
    CHECK(picture(R"({"a\\\"b":1})") == ".#######....");  // three: the last one escapes the quote
    CHECK(picture(R"("a","b")") == "##..##.");
    CHECK(picture(R"(["abc)") == ".####!");
    CHECK(picture(R"("a\")") == "####!");
    CHECK(picture("\"a\\") == "###!");
}

TEST_CASE("task2: a row of backslashes of each length at each place") {
    for (std::size_t begin = 0; begin <= 66; ++begin) {
        for (std::size_t length = 0; length <= 130; ++length) {
            if (!optimized && (begin * 131 + length) % 5 != 0) continue;
            const std::string text = "\"" + std::string(begin, 'x') + std::string(length, '\\') + "\" , \"y\" ";
            check_mask(text);
        }
    }
}

TEST_CASE("task2: string_mask of random texts, all sizes") {
    Random rng(372);
    for (std::size_t n : text_sizes())
        for (std::string_view letters : {"\\\"ab", "\\\\\\\\\"", "aaaaaaaaaaaaaaaaa\\\"", "\"", "\\", "\"a"})
            for (int repeat = 0; repeat < 3; ++repeat) check_mask(random_text(n, letters, rng));
}

// ---------------------------------------------------------------- Task 3

namespace {

template <class F>
std::optional<Positions> run_json(F f, std::string_view json) {
    Guarded<std::uint32_t> out(json.size());
    const std::optional<std::size_t> n = f(json, std::span(out.data(), out.size()));
    if (!n) return std::nullopt;
    REQUIRE(*n <= json.size());
    return Positions(out.begin(), out.begin() + *n);
}

void check_json(std::string_view json) {
    CAPTURE(json);
    const auto g = Guarded<char>::copy(json);
    CHECK(run_json(json_index, view(g)) == run_json(baseline::json_index, view(g)));
}

}  // namespace

TEST_CASE("task3: json_index of small texts") {
    CHECK(run_json(json_index, "") == Positions{});
    CHECK(run_json(json_index, " \n") == Positions{});
    CHECK(run_json(json_index, "12") == Positions{0});
    //                          0123456789012345678901234567
    CHECK(run_json(json_index, R"({"a": [1, true,null], "b":"x,y"})") == Positions{0, 1, 4, 6, 7, 8, 10, 14, 15, 19, 20, 22, 25, 26, 31});
    CHECK(run_json(json_index, R"({"a\"{": -1.5e3 })") == Positions{0, 1, 7, 9, 16});
    CHECK(run_json(json_index, R"(["a)") == std::nullopt);
    CHECK(run_json(json_index, "a\"b\"c") == Positions{0, 1, 4});  // not JSON: a letter, a string, a letter
}

TEST_CASE("task3: json_index of random texts, all sizes") {
    Random rng(373);
    for (std::size_t n : text_sizes())
        for (std::string_view letters : {"{}[]:,\" \t\n\r\\0a", "{}[]:,", "1 ", "\"\\", "ab", "aaaaaaaaaa,\"", "   \n12,"})
            for (int repeat = 0; repeat < 3; ++repeat) check_json(random_text(n, letters, rng));
}

TEST_CASE("task3: each byte at each place") {
    for (int c = 0; c < 256; ++c) {
        for (std::size_t at = 0; at < 70; ++at) {
            if (!optimized && at % 5 != 0) continue;
            std::string text(70, ' ');
            text[at] = static_cast<char>(c);
            if (at + 1 < text.size()) text[at + 1] = 'x';
            check_json(text);
        }
    }
}

TEST_CASE("task3: json_index of a document") {
    const std::string json = make_json(optimized ? 3000 : 300, 3731);
    check_json(json);
    check_json(std::string_view(json).substr(0, json.size() / 2));
}

// ---------------------------------------------------------------- Task 4

namespace {

bool parse_one(std::string_view text, Field f, std::uint64_t& value) {
    return parse_integers(text, std::span(&f, 1), std::span(&value, 1));
}

}  // namespace

TEST_CASE("task4: integers of each length, at the two ends of a text") {
    Random rng(374);
    for (Side side : {Side::end, Side::begin}) {
        for (std::size_t length = 1; length <= 16; ++length) {
            for (int repeat = 0; repeat < 20; ++repeat) {
                const std::string digits = repeat == 0 ? std::string(length, '0') : repeat == 1 ? std::string(length, '9')
                                                                                                : random_text(length, "0123456789", rng);
                std::uint64_t want = 0;
                std::from_chars(digits.data(), digits.data() + digits.size(), want);
                for (std::string_view around : {"", ",", "9", "xxxxxxx,"}) {  // the characters before and after the number
                    const std::string text = std::string(around) + digits + std::string(around);
                    CAPTURE(text);
                    CAPTURE(length);
                    const auto g = Guarded<char>::copy(text, side);
                    std::uint64_t value = 1;
                    const auto begin = static_cast<std::uint32_t>(around.size());
                    REQUIRE(parse_one(view(g), {begin, begin + static_cast<std::uint32_t>(length)}, value));
                    CHECK(value == want);
                }
            }
        }
    }
}

TEST_CASE("task4: each byte at each place of a number") {
    for (std::uint32_t length = 1; length <= 16; ++length) {
        for (std::uint32_t at = 0; at < length; ++at) {
            for (int c = 0; c < 256; ++c) {
                std::string text(length, '5');
                text[at] = static_cast<char>(c);
                CAPTURE(length);
                CAPTURE(at);
                CAPTURE(c);
                std::uint64_t value = 0;
                CHECK(parse_one(text, {0, length}, value) == (c >= '0' && c <= '9'));
            }
        }
    }
}

TEST_CASE("task4: a field that is empty or too long") {
    std::uint64_t value = 0;
    CHECK(!parse_one("", {0, 0}, value));
    CHECK(!parse_one("12345678", {3, 3}, value));
    CHECK(!parse_one("12345678901234567890", {3, 3}, value));  // digits before and after it
    CHECK(!parse_one("12345678901234567", {0, 17}, value));
    CHECK(!parse_one(std::string(300, '1'), {0, 272}, value));  // 272 = 256 + 16
    CHECK(parse_integers("", {}, {}));
}

TEST_CASE("task4: a column of integers, and one wrong field") {
    for (std::size_t n : {1, 2, 3, 4, 5, 7, 8, 9, 100, 5000}) {
        CAPTURE(n);
        const Column c = make_integers(n, 3741 + n);
        const auto text = Guarded<char>::copy(std::string_view(c.text).substr(0, c.fields.back().end));  // without the last newline
        std::vector<std::uint64_t> got(n), want(n);
        REQUIRE(baseline::parse_integers(view(text), c.fields, want));
        REQUIRE(parse_integers(view(text), c.fields, got));
        CHECK(got == want);

        std::vector<Field> reversed(c.fields.rbegin(), c.fields.rend());  // the fields can come in any order
        REQUIRE(parse_integers(view(text), reversed, got));
        std::ranges::reverse(got);
        CHECK(got == want);

        for (std::size_t wrong : {std::size_t{0}, n / 2, n - 1}) {
            std::string bad(view(text));
            bad[c.fields[wrong].end - 1] = 'x';
            CHECK(!parse_integers(bad, c.fields, got));
        }
    }
}

// ---------------------------------------------------------------- Task 5

namespace {

// The right answer, from the standard library.
double nearest_double(std::string_view text) {
    double value = 0;
    const auto r = std::from_chars(text.data(), text.data() + text.size(), value);
    if (r.ec == std::errc::result_out_of_range) return std::strtod(std::string(text).c_str(), nullptr);  // infinity or 0
    REQUIRE(r.ec == std::errc());
    REQUIRE(r.ptr == text.data() + text.size());
    return value;
}

// Equal bits, so that 0 and -0 are different.
void check_double(std::string_view text) {
    CAPTURE(text);
    const auto g = Guarded<char>::copy(text);
    double value = 12345;
    REQUIRE(parse_double(view(g), value));
    CHECK(std::bit_cast<std::uint64_t>(value) == std::bit_cast<std::uint64_t>(nearest_double(text)));
}

std::string print(const char* format, auto... values) {
    std::string s(1200, '\0');
    const int n = std::snprintf(s.data(), s.size(), format, values...);
    s.resize(static_cast<std::size_t>(n));
    return s;
}

double random_double(Random& rng) {  // all finite bit patterns equally often: all exponents, also the subnormals
    for (;;) {
        const auto x = std::bit_cast<double>(rng());
        if (std::isfinite(x)) return x;
    }
}

}  // namespace

TEST_CASE("task5: the form of a number") {
    for (std::string_view text : {"0", "-0", "7", "007", "1.5", "-1.5", "0.1", "1e5", "1E5", "1e+5", "1e-5", "1.25e2", "123456789012345678901234567890", "0.0"})
        check_double(text);
    for (std::string_view text : {"", "-", "+1", ".", ".5", "5.", "-.5", "1.e5", "1e", "1e+", "1e-", "e5", "1 ", " 1", "1,5", "1.5.5", "--1", "1e5.0", "0x10", "inf",
                                  "nan", "Infinity", "1_000", "12a", "a12", "1.5f", "1e5e5", "12345678x", "1.2345678x", "1.12345678901234567890123x"}) {
        CAPTURE(text);
        const auto g = Guarded<char>::copy(text);
        double value = 0;
        CHECK(!parse_double(view(g), value));
    }
    double value = 0;
    CHECK(!parse_double("1\0"sv, value));
}

TEST_CASE("task5: numbers that are hard to round") {
    for (std::string_view text : {
             "0.1", "0.2", "0.3", "1e22", "1e23", "8.5e22", "9007199254740991", "9007199254740992",
             "9007199254740993",  // 2^53 + 1: in the middle between two doubles, the lower one is even
             "9007199254740995",  // in the middle, the upper one is even
             "9007199254740993.0", "900719925474099.3e1", "9007199254740993e0", "18014398509481986", "18014398509481990", "9223372036854775807",
             "9223372036854775808", "18446744073709551615", "18446744073709551616", "9999999999999999999", "10000000000000000000",
             "1.7976931348623157e308",   // the largest double
             "1.7976931348623158e308",   // is nearest to it too
             "1.7976931348623159e308",   // is infinity
             "1.8e308", "1e309", "1e400", "-1e400", "123456789e301",
             "2.2250738585072014e-308",  // the smallest normal double
             "2.2250738585072011e-308",  // this number stopped PHP in 2011
             "2.2250738585072012e-308",  // and this one Java
             "2.225073858507201e-308", "4.9406564584124654e-324", "5e-324", "2.4703282292062328e-324", "2.4703282292062327e-324", "2.5e-324", "2e-324",
             "1e-324", "1e-400", "-1e-400", "6.9294956446009195e15", "3.518437208883201171875e13", "7.2057594037927933e16", "5.3151e-310",
             "0.000000000000000000000000000000000000000000001", "1000000000000000000000000000000000000000000000000", "1090544144181609348671888949248",
             "1.0000000000000002220446049250313", "1.00000000000000033306690738754696212708950042724609375", "0.500000000000000166533453693773481063544750213623046875"})
        check_double(text);
}

TEST_CASE("task5: every number with at most 19 digits needs no slow call") {
    Random rng(375);
    const std::uint64_t before = exact_calls();
    const int repeats = optimized ? 200'000 : 5000;
    for (int i = 0; i < repeats; ++i) {
        const double x = random_double(rng);
        const std::string text = print("%.16e", x);  // 17 digits are enough to find the same double again
        CAPTURE(text);
        double value = 0;
        REQUIRE(parse_double(text, value));
        REQUIRE(std::bit_cast<std::uint64_t>(value) == std::bit_cast<std::uint64_t>(x));
    }
    for (int i = 0; i < repeats; ++i) {  // w * 10^q with 1 to 19 digits, and powers from far below to far above the doubles
        const std::string w = std::to_string((rng() >> rng.below(64)) % 10'000'000'000'000'000'000ULL);
        const std::string text = w + "e" + std::to_string(static_cast<int>(rng.below(680)) - 355);
        CAPTURE(text);
        double value = 0;
        REQUIRE(parse_double(text, value));
        REQUIRE(std::bit_cast<std::uint64_t>(value) == std::bit_cast<std::uint64_t>(nearest_double(text)));
    }
    for (int i = 0; i < repeats; ++i) {  // 19 digits, as near as possible to the middle between two doubles
        const double x = std::abs(random_double(rng));
        const std::string text = print("%.18Le", (static_cast<long double>(x) + static_cast<long double>(std::nextafter(x, INFINITY))) / 2);
        if (text.contains("inf")) continue;
        CAPTURE(text);
        double value = 0;
        REQUIRE(parse_double(text, value));
        REQUIRE(std::bit_cast<std::uint64_t>(value) == std::bit_cast<std::uint64_t>(nearest_double(text)));
    }
    CHECK(exact_calls() - before == 0);
}

TEST_CASE("task5: numbers in the middle between two doubles, with all their digits") {
    // A long double has 11 bits more than a double, so it can hold the middle exactly, and
    // printf writes all of its digits, up to about 770.
    static_assert(std::numeric_limits<long double>::digits == 64);
    Random rng(3752);
    for (int i = 0; i < (optimized ? 3000 : 200); ++i) {
        const double x = std::abs(i % 4 == 0 ? std::ldexp(static_cast<double>(rng() >> 11), static_cast<int>(rng.below(120)) - 60) : random_double(rng));
        const long double middle = (static_cast<long double>(x) + static_cast<long double>(std::nextafter(x, INFINITY))) / 2;
        if (!std::isfinite(static_cast<double>(middle))) continue;
        std::string digits = print("%.780Le", middle);  // d.ddddde[+-]ddd
        const std::size_t e = digits.find('e');
        std::size_t last = digits.find_last_not_of('0', e - 1);  // the last digit that is not 0
        const std::string exponent = digits.substr(e), exact = digits.substr(0, last + 1) + (digits[last] == '.' ? "0" : "");
        check_double(exact + exponent);                    // in the middle: the even one
        check_double(exact + "0000000001" + exponent);     // a little more
        std::string less = exact;                           // a little less
        if (less.back() != '0') --less.back(), check_double(less + "9999999999" + exponent);
    }
}

TEST_CASE("task5: numbers with more than 19 digits need the slow function only rarely") {
    Random rng(3753);
    const std::uint64_t before = exact_calls();
    const std::uint64_t repeats = optimized ? 100'000 : 5000;
    for (std::uint64_t i = 0; i < repeats; ++i) {
        std::string text = std::string(1, static_cast<char>('1' + rng.below(9))) + random_text(19 + rng.below(20), "0123456789", rng);
        text.insert(1 + rng.below(18), 1, '.');
        text += "e" + std::to_string(static_cast<int>(rng.below(600)) - 300);
        CAPTURE(text);
        double value = 0;
        REQUIRE(parse_double(text, value));
        REQUIRE(std::bit_cast<std::uint64_t>(value) == std::bit_cast<std::uint64_t>(nearest_double(text)));
    }
    CHECK(exact_calls() - before < repeats / 50);  // at most 2 %

    const std::uint64_t now = exact_calls();
    for (std::string_view text : {"0.0000000000000000000000000123", "0000000000000000000000000001.5", "1.5000000000000000000000000000", "123000000000000000000000000"})
        check_double(text);  // zeros in front and at the end do not count as digits
    CHECK(exact_calls() - now == 0);
}

TEST_CASE("task5: numbers that a stranger might send") {
    check_double("1e99999999999999999999999999");
    check_double("-1e-99999999999999999999999999");
    check_double("0e99999999999999999999999999");
    check_double("1e" + std::string(100'000, '0') + "5");
    check_double("0." + std::string(100'000, '0') + "123e100000");  // = 0.123
    check_double("1" + std::string(100'000, '0') + "e-100000");     // = 1
    check_double(std::string(100'000, '0') + "1.5");
    check_double("0." + std::string(400, '0') + "1");
    check_double(std::string(400, '9'));
    check_double("0." + std::string(100'000, '9'));
}

// ---------------------------------------------------------------- Task 6

TEST_CASE("task6: unpack integers of each width") {
    Random rng(376);
    std::vector<std::size_t> sizes = {63, 64, 65, 200, 1000};
    for (std::size_t n = 0; n <= 40; ++n) sizes.push_back(n);
    for (unsigned bits = 0; bits <= 32; ++bits) {
        for (std::size_t n : sizes) {
            for (std::uint32_t reference : {0u, 1000u, 0xFFFF'FFF0u}) {
                CAPTURE(bits);
                CAPTURE(n);
                CAPTURE(reference);
                const std::uint64_t limit = std::uint64_t{1} << bits;
                std::vector<std::uint32_t> values(n), want(n);
                for (std::size_t i = 0; i < n; ++i) {
                    const std::uint64_t kind = rng.below(8);
                    values[i] = static_cast<std::uint32_t>(kind == 0 ? 0 : kind == 1 ? limit - 1 : rng.below(limit));
                    want[i] = reference + values[i];
                }
                const auto packed = Guarded<std::uint8_t>::copy(pack(values, bits));  // exactly as many bytes as necessary
                Guarded<std::uint32_t> out(n);
                REQUIRE(unpack(std::span(packed.data(), packed.size()), bits, reference, std::span(out.data(), n)));
                CHECK(std::ranges::equal(out, want));
            }
        }
    }
}

TEST_CASE("task6: unpack with lengths that lie") {
    std::vector<std::uint32_t> out(100);
    const std::vector<std::uint8_t> bytes(400, 0xFF);
    for (unsigned bits = 1; bits <= 32; ++bits) {
        CAPTURE(bits);
        const std::size_t need = (out.size() * bits + 7) / 8;
        const auto shorter = Guarded<std::uint8_t>::copy(std::span(bytes).first(need - 1));
        CHECK(!unpack(std::span(shorter.data(), shorter.size()), bits, 0, out));
        CHECK(!unpack({}, bits, 0, out));
        CHECK(unpack(std::span(bytes).first(need), bits, 0, out));
        CHECK(std::ranges::count(out, static_cast<std::uint32_t>((std::uint64_t{1} << bits) - 1)) == 100);
    }
    for (unsigned bits : {33u, 64u, 255u, 0xFFFF'FFFFu}) CHECK(!unpack(bytes, bits, 0, std::span(out).first(8)));  // there are enough bytes for the first three
    CHECK(unpack({}, 0, 7, out));
    CHECK(std::ranges::count(out, 7u) == 100);
    CHECK(unpack({}, 32, 7, {}));
}

TEST_CASE("task6: prefix_sum") {
    Random rng(3762);
    for (std::size_t n = 0; n <= 80; ++n) {
        for (std::uint32_t start : {0u, 1u, 0xFFFF'FFFFu}) {
            CAPTURE(n);
            CAPTURE(start);
            Guarded<std::uint32_t> values(n);
            for (std::uint32_t& v : values) v = static_cast<std::uint32_t>(rng());
            std::vector<std::uint32_t> want(values.begin(), values.end());
            baseline::prefix_sum(want, start);
            prefix_sum(std::span(values.data(), n), start);
            CHECK(std::ranges::equal(values, want));
        }
    }
}

// ---------------------------------------------------------------- Task 7

namespace {

// Integers of 1 to 4 bytes, all lengths equally often, with the limits of each length.
std::vector<std::uint32_t> integers_of_all_lengths(std::size_t n, Random& rng) {
    std::vector<std::uint32_t> v(n);
    for (std::uint32_t& x : v) {
        const auto bits = static_cast<unsigned>(8 * (1 + rng.below(4)));
        const std::uint64_t limit = std::uint64_t{1} << bits, kind = rng.below(6);
        x = static_cast<std::uint32_t>(kind == 0 ? limit - 1 : kind == 1 ? limit >> 8 : rng.below(limit));
    }
    return v;
}

}  // namespace

TEST_CASE("task7: svb_decode, all sizes") {
    Random rng(377);
    std::vector<std::size_t> sizes = {127, 128, 129, 1000};
    for (std::size_t n = 0; n <= 70; ++n) sizes.push_back(n);
    for (std::size_t n : sizes) {
        for (int repeat = 0; repeat < 10; ++repeat) {
            CAPTURE(n);
            const std::vector<std::uint32_t> want = integers_of_all_lengths(n, rng);
            const std::vector<std::uint8_t> code = svb_encode(want);
            const auto in = Guarded<std::uint8_t>::copy(code);
            Guarded<std::uint32_t> out(n);
            CHECK(svb_decode(std::span(in.data(), in.size()), std::span(out.data(), n)) == code.size());
            CHECK(std::ranges::equal(out, want));

            std::vector<std::uint8_t> longer = code;  // other data can come after the integers
            longer.resize(code.size() + 40, 0xEE);
            CHECK(svb_decode(longer, std::span(out.data(), n)) == code.size());
            CHECK(std::ranges::equal(out, want));
        }
    }
}

TEST_CASE("task7: each control byte") {
    for (unsigned control = 0; control < 256; ++control) {
        std::vector<std::uint8_t> code = {static_cast<std::uint8_t>(control)};
        for (std::uint8_t b = 1; b <= 16; ++b) code.push_back(b);
        std::vector<std::uint32_t> got(4), want(4);
        CAPTURE(control);
        CHECK(svb_decode(code, got) == baseline::svb_decode(code, want));
        CHECK(got == want);  // also a small number in 4 bytes is correct
    }
}

TEST_CASE("task7: an input that is too short, cut at each place") {
    Random rng(3772);
    for (std::size_t n : {1, 3, 4, 5, 8, 23, 64}) {
        const std::vector<std::uint8_t> code = svb_encode(integers_of_all_lengths(n, rng));
        for (std::size_t length = 0; length < code.size(); ++length) {
            CAPTURE(n);
            CAPTURE(length);
            const auto in = Guarded<std::uint8_t>::copy(std::span(code).first(length));
            Guarded<std::uint32_t> out(n);
            CHECK(svb_decode(std::span(in.data(), length), std::span(out.data(), n)) == std::nullopt);
        }
    }
}

// ---------------------------------------------------------------- Task 8

namespace {

bool same(const Orders& a, const Orders& b) {
    if (a.rows() != b.rows()) return false;
    for (std::size_t r = 0; r < a.rows(); ++r)
        if (a.id[r] != b.id[r] || a.note[r].begin != b.note[r].begin || a.note[r].end != b.note[r].end || a.price[r] != b.price[r]) return false;
    return true;
}

// The right answer, on one thread: the simple csv_index for the whole text, and then all fields.
bool parse_simply(std::string_view text, Orders& out) {
    std::vector<std::uint32_t> ends(text.size());
    const CsvIndex r = baseline::csv_index(text, false, ends);
    if (r.inside_quotes || r.separators % 3 != 0 || (!text.empty() && text.back() != '\n')) return false;
    out.resize(r.separators / 3);
    return parse_fields(text, 0, std::span(ends).first(r.separators), 0, 0, out);
}

void check_table(std::string_view text) {
    Orders want;
    REQUIRE(parse_simply(text, want));
    const auto g = Guarded<char>::copy(text);
    with_thread_counts([&] {
        Orders got;
        REQUIRE(parse_orders(view(g), got));
        CHECK(same(got, want));
    });
}

void check_wrong(std::string_view text) {
    CAPTURE(text.substr(0, 200));
    Orders out;
    REQUIRE(!parse_simply(text, out));
    with_thread_counts([&] { CHECK(!parse_orders(text, out)); });
}

}  // namespace

TEST_CASE("task8: small tables") {
    check_table("");
    check_table("1,\"\",2\n");
    check_table("1,\"a\",2.5\n22,\"b, c\",0.25\n");
    Orders t;
    REQUIRE(parse_orders("4711,\"Two boxes, ring \"\"Smith\"\"\",19.99\n5,\"line 1\nline 2\",-1e3\n", t));
    REQUIRE(t.rows() == 2);
    CHECK(t.id[0] == 4711);
    CHECK(t.price[0] == 19.99);
    CHECK(t.note[0].begin == 6);
    CHECK(t.note[0].end == 31);
    CHECK(t.id[1] == 5);
    CHECK(t.price[1] == -1000);
    for (std::size_t rows = 1; rows <= 40; ++rows) check_table(make_orders(rows, 378 + rows));
}

TEST_CASE("task8: larger tables") {
    check_table(make_orders(optimized ? 40'000 : 4000, 3781));
    // Texts of almost the same size: the parts begin at other places.
    const std::string text = make_orders(200, 3782);
    for (std::size_t i = 1; i <= 64; ++i) check_table("1,\"" + std::string(i, 'x') + "\",2\n" + text);
}

TEST_CASE("task8: notes that are longer than a part, and notes that look like a table") {
    const std::string before = make_orders(50, 3783), after = make_orders(50, 3784);
    const auto with_note = [&](const std::string& note) { return before + "7,\"" + note + "\",8.5\n" + after; };
    check_table(with_note(std::string(20'000, 'x')));
    check_table(with_note(std::string(20'000, ',')));
    check_table(with_note(std::string(20'000, '\n')));
    std::string rows;  // each line of this note is a correct row, and each quote in it is doubled
    for (int i = 0; i < 500; ++i) rows += std::to_string(i) + ",\"\"a, b\"\",2.5\n";
    check_table(with_note(rows));
    check_table("7,\"" + std::string(5000, '\n') + "\",8.5\n");  // one row
}

TEST_CASE("task8: wrong tables") {
    const std::string good = make_orders(300, 3785);
    const std::size_t middle = good.find("\n", good.size() / 2) + 1;  // possibly inside a note: then the table is wrong too
    check_wrong("1,\"a\",2");                 // no newline at the end
    check_wrong(good + "1,\"a\",2");
    check_wrong("\n");
    check_wrong("1,\"a\"\n");                 // two fields
    check_wrong("1,\"a\",2,3\n");             // four fields
    check_wrong(good + "1,\"a\",2,3\n");
    check_wrong("1,\"a\",2,3\n4,\"b\"\n");    // four and two: together the right number
    check_wrong("1,\"a\"\n4,\"b\",2,3\n");
    check_wrong(good + "1,\"a\",2,3\n4,\"b\"\n" + good);
    check_wrong(good + "x,\"a\",2\n" + good);  // the id is not an integer
    check_wrong(good + "-1,\"a\",2\n" + good);
    check_wrong(good + ",\"a\",2\n" + good);
    check_wrong(good + "1,\"a\",x\n" + good);  // the price is not a number
    check_wrong(good + "1,\"a\",\n" + good);
    check_wrong(good + "1,a,2\n" + good);      // a note without quotes
    check_wrong(good + "1,,2\n" + good);
    check_wrong("1,\"a,2\n");                  // a quote without a partner
    check_wrong(good + "1,\"a,2\n" + good);
    check_wrong("1,\"a\",2\n\"b\n");           // a good row, and then a quote without a partner
    check_wrong(good + "\"\n");
    check_wrong("1,\"a\",2\n3");               // a good row, and then something
    check_wrong(good + " ");
    check_wrong(good.substr(0, middle) + "\"" + good.substr(middle));
}

// ---------------------------------------------------------------- Given code

TEST_CASE("given: the table of the powers of five") {
    const auto at = [](int q) { return powers_of_five[static_cast<std::size_t>(q - smallest_power)]; };
    CHECK(at(0).high == 0x8000'0000'0000'0000);
    CHECK(at(0).low == 0);
    CHECK(at(1).high == 0xA000'0000'0000'0000);   // 5 = 101 in binary
    CHECK(at(-1).high == 0xCCCC'CCCC'CCCC'CCCC);  // 1/5 = 0.00110011..., and 1 more in the last place
    CHECK(at(-1).low == 0xCCCC'CCCC'CCCC'CCCD);
    CHECK(at(55).high == 0xD0CF'4B50'CFE2'0765);  // the last one that is exact
    CHECK(at(55).low == 0xFFF4'B4E3'F741'CF6D);
    CHECK(at(308).high == 0x8E67'9C2F'5E44'FF8F);
    CHECK(at(-342).high == 0xEEF4'53D6'923B'D65A);
    CHECK(at(-342).low == 0x113F'AA29'06A1'3B3F);
}

TEST_CASE("given: UTF-8") {
    const auto check = [](std::string_view text) {
        CAPTURE(text);
        const auto g = Guarded<char>::copy(text);
        CHECK(is_utf8(view(g)) == baseline::is_utf8(text));
    };
    CHECK(is_utf8(""));
    CHECK(is_utf8("Grüße, 東京 🐟"));
    CHECK(!is_utf8("\xC0\xAF"));      // a long form of '/': an old way around a filter
    CHECK(!is_utf8("\xED\xA0\x80"));  // half of a UTF-16 pair
    CHECK(!is_utf8("\xF4\x90\x80\x80"));
    CHECK(is_utf8(make_json(100, 3791)));

    // All pairs of bytes, and 3 and 4 bytes with the values at the limits, at the border of two blocks and at the end.
    const std::vector<int> limits = {0x00, 0x7F, 0x80, 0x8F, 0x90, 0x9F, 0xA0, 0xBF, 0xC0, 0xC1, 0xC2, 0xDF, 0xE0, 0xE1, 0xEC, 0xED, 0xEE, 0xEF, 0xF0, 0xF1, 0xF4, 0xF5, 0xFF};
    std::vector<std::string> pieces;
    for (int a = 0; a < 256; ++a)
        for (int b = 0; b < 256; ++b) pieces.push_back({static_cast<char>(a), static_cast<char>(b)});
    for (int a : limits)
        for (int b : limits)
            for (int c : limits) {
                pieces.push_back({static_cast<char>(a), static_cast<char>(b), static_cast<char>(c)});
                if (a >= 0xF0)
                    for (int d : limits) pieces.push_back({static_cast<char>(a), static_cast<char>(b), static_cast<char>(c), static_cast<char>(d)});
            }
    std::size_t wrong = 0;
    for (std::size_t p = 0; p < pieces.size(); ++p) {
        for (std::size_t before : {std::size_t{0}, 29 + p % 4}) {
            const std::string text = std::string(before, 'x') + pieces[p] + std::string(p % 3 * 20, 'y');
            wrong += is_utf8(text) != baseline::is_utf8(text);
        }
    }
    CHECK(wrong == 0);
    Random rng(3792);
    for (std::size_t n = 0; n <= 130; ++n)
        for (std::string_view letters : {"a\xC3\xA4", "\xE6\x9D\xB1", "\xF0\x9F\x90\x9F", "ab\x80"}) check(random_text(n, letters, rng));
}

TEST_CASE("given: LZ4") {
    const auto bytes = [](std::string_view s) { return std::vector<std::uint8_t>(s.begin(), s.end()); };
    // The library liblz4 wrote this block (LZ4_compress_default of version 1.10).
    const std::string_view song = "sing a song of sixpence, sing a song of sixpence, a pocket full of rye, rye, rye, rye, rye, rye, rye!";
    const std::string_view block = "\xFF\nsing a song of sixpence, \x19\0\6\xD0" "a pocket full4\0Orye,\5\0\6P rye!"sv;
    CHECK(block.size() == 60);
    for (auto decode : {lz4_decode, lz4_decode_wild}) {
        std::vector<std::uint8_t> out(song.size());
        CHECK(decode(bytes(block), out) == song.size());
        CHECK(out == bytes(song));
        out.pop_back();  // no room for the last byte
        CHECK(decode(bytes(block), out) == std::nullopt);
    }

    Random rng(3793);
    std::vector<std::vector<std::uint8_t>> texts = {bytes(make_orders(200, 1)), bytes(make_json(100, 2)), std::vector<std::uint8_t>(100'000, 7)};
    for (std::size_t length = 0; length <= 100; ++length) texts.push_back(bytes(random_text(length, "ab", rng)));
    for (std::size_t period = 1; period <= 40; ++period) {
        std::string s = random_text(period, "abcdefgh", rng);
        while (s.size() < 1000) s += s;
        texts.push_back(bytes(s));
    }
    for (const auto& text : texts) {
        CAPTURE(text.size());
        const auto code = Guarded<std::uint8_t>::copy(lz4_encode(text));
        for (auto decode : {lz4_decode, lz4_decode_wild}) {
            for (std::size_t room : {std::size_t{0}, std::size_t{64}}) {
                Guarded<std::uint8_t> back(text.size() + room);
                CHECK(decode(std::span(code.data(), code.size()), std::span(back.data(), back.size())) == text.size());
                CHECK(std::equal(text.begin(), text.end(), back.begin()));
            }
        }
        if (text.size() < 3000) {  // wrong blocks: a byte changed, or the end cut off. The two decoders say the same, and nobody leaves the arrays.
            for (int repeat = 0; repeat < 30; ++repeat) {
                std::vector<std::uint8_t> bad(code.begin(), code.end());
                bad[rng.below(bad.size())] = static_cast<std::uint8_t>(rng());
                if (repeat % 3 == 0) bad.resize(rng.below(bad.size() + 1));
                const auto in = Guarded<std::uint8_t>::copy(bad);
                Guarded<std::uint8_t> a(text.size() + 20), b(text.size() + 20);
                const auto ra = lz4_decode(std::span(in.data(), in.size()), std::span(a.data(), a.size()));
                const auto rb = lz4_decode_wild(std::span(in.data(), in.size()), std::span(b.data(), b.size()));
                CHECK(ra == rb);
                if (ra) CHECK(std::equal(a.begin(), a.begin() + *ra, b.begin()));
            }
        }
    }
}

TEST_CASE("given: FSST") {
    std::vector<std::string> urls;
    Random rng(3794);
    for (int i = 0; i < 2000; ++i)
        urls.push_back("https://www." + random_text(3, "abc", rng) + ".example.com/" + (i % 3 == 0 ? "products/" : "users/") + std::to_string(rng.below(10'000)));
    std::vector<std::string_view> views(urls.begin(), urls.end());
    const SymbolTable table{std::span(views).first(500)};
    CHECK(table.size() <= 255);
    std::size_t before = 0, after = 0;
    for (std::string_view url : views) {
        std::vector<std::uint8_t> code, again;
        table.encode(url, code);
        table.encode(url, again);
        CHECK(code == again);
        const auto in = Guarded<std::uint8_t>::copy(code);
        Guarded<char> out(url.size() + 8);
        REQUIRE(table.decode(std::span(in.data(), in.size()), std::span(out.data(), out.size())) == url.size());
        CHECK(std::string_view(out.data(), url.size()) == url);
        before += url.size();
        after += code.size();
    }
    CHECK(after < before / 2);
    for (int repeat = 0; repeat < 2000; ++repeat) {  // any bytes as a code: an answer or an error, and never a byte outside `out`
        std::vector<std::uint8_t> code(rng.below(20));
        for (auto& c : code) c = static_cast<std::uint8_t>(rng());
        Guarded<char> out(rng.below(60));
        table.decode(code, std::span(out.data(), out.size()));
    }
}
