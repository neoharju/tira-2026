// Tests for week 45. Run one task: ./w45_test --test-case="task1*"
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <limits>
#include <numeric>
#include <random>
#include <string>
#include <utility>
#include <vector>

#include "checks.hpp"
#include "gpu.hpp"
#include "task5_fp8.hpp"
#include "task7_layout.hpp"
#include "tasks.hpp"

using namespace w45;

namespace {

using Rng = std::mt19937_64;
using Floats = std::vector<float>;

float to_float(float x) { return x; }
float to_float(half x) { return __half2float(x); }
template <class T>
T from_float(float x) {
    if constexpr (std::is_same_v<T, half>) return __float2half(x);
    else return x;
}

// Integers from -most to most. All sums of their products are exact, also in floats.
template <class T>
std::vector<T> integers(std::size_t n, int most, Rng& rng) {
    std::vector<T> values(n);
    for (T& v : values) v = from_float<T>(static_cast<float>(static_cast<int>(rng() % static_cast<unsigned>(2 * most + 1)) - most));
    return values;
}

template <class T>
Floats product_on_host(Shape s, const std::vector<T>& a, const std::vector<T>& b) {
    const auto m = static_cast<std::size_t>(s.m), n = static_cast<std::size_t>(s.n), k = static_cast<std::size_t>(s.k);
    Floats rows(k * n), c(m * n);
    std::ranges::transform(b, rows.begin(), [](T x) { return to_float(x); });
#pragma omp parallel for
    for (std::size_t i = 0; i < m; ++i)
        for (std::size_t e = 0; e < k; ++e) {
            const float x = to_float(a[i * k + e]);
#pragma omp simd
            for (std::size_t j = 0; j < n; ++j) c[i * n + j] += x * rows[e * n + j];
        }
    return c;
}

// The first place where two results are different, as a text. It's empty if they are equal.
std::string difference(const Floats& got, const Floats& want, std::size_t columns) {
    std::size_t wrong = 0, first = 0;
    for (std::size_t p = want.size(); p-- > 0;)
        if (got[p] != want[p]) ++wrong, first = p;
    if (wrong == 0) return "";
    return std::to_string(wrong) + " wrong numbers. The first one is in row " + std::to_string(first / columns) + " and column " + std::to_string(first % columns) + ": " +
           std::to_string(got[first]) + " and not " + std::to_string(want[first]);
}

template <class T, class Multiply>
void check_product(Shape s, const std::vector<T>& a, const std::vector<T>& b, Multiply multiply) {
    CAPTURE(s.m);
    CAPTURE(s.n);
    CAPTURE(s.k);
    cuda::stream stream{tira::gpu()};
    const auto gpu_a = tira::to_gpu(stream, a), gpu_b = tira::to_gpu(stream, b);
    auto c = tira::to_gpu(stream, Floats(static_cast<std::size_t>(s.m) * static_cast<std::size_t>(s.n), 7777.0f));
    multiply(stream, s, span<const T>(gpu_a), span<const T>(gpu_b), span<float>(c));
    CHECK(difference(tira::to_host(stream, c), product_on_host(s, a, b), static_cast<std::size_t>(s.n)) == "");
}

template <class T, class Multiply>
void check_products(Multiply multiply, std::uint64_t seed) {
    Rng rng(seed);
    const auto count = [](int rows, int columns) { return static_cast<std::size_t>(rows) * static_cast<std::size_t>(columns); };
    // If a is the identity matrix, c has to be the same as b.
    Shape s{256, 256, 256};
    std::vector<T> identity(count(s.m, s.k), from_float<T>(0));
    for (std::size_t i = 0; i < 256; ++i) identity[i * 257] = from_float<T>(1);
    check_product<T>(s, identity, integers<T>(count(s.k, s.n), 4, rng), multiply);

    std::vector<Shape> shapes{{256, 256, 64}, {256, 512, 128}, {768, 256, 192}, {256, 256, 1024}};
    if (!tira::checked) shapes.insert(shapes.end(), {{512, 1280, 320}, {1536, 768, 448}, {1024, 1024, 2048}, {256, 4096, 64}, {4096, 256, 64}});
    for (const Shape& shape : shapes) check_product<T>(shape, integers<T>(count(shape.m, shape.k), 4, rng), integers<T>(count(shape.k, shape.n), 4, rng), multiply);

    // Here most of the sums are larger than 65,504, so they don't fit into 16 bits.
    s = {256, 256, 512};
    std::vector<T> a = integers<T>(count(s.m, s.k), 40, rng), b = integers<T>(count(s.k, s.n), 40, rng);
    for (T& x : a) x = from_float<T>(std::abs(to_float(x)));
    for (T& x : b) x = from_float<T>(std::abs(to_float(x)));
    check_product<T>(s, a, b, multiply);
}

}  // namespace

TEST_CASE("task1 multiply") { check_products<float>(multiply, 1); }

TEST_CASE("task2 multiply_wmma") { check_products<half>(multiply_wmma, 2); }

TEST_CASE("task3 small_products") {
    cuda::stream stream{tira::gpu()};
    const auto run = [&](const std::vector<half>& a, const std::vector<half>& b) {
        const auto gpu_a = tira::to_gpu(stream, a), gpu_b = tira::to_gpu(stream, b);
        auto c = tira::to_gpu(stream, Floats(a.size(), 7777.0f));
        small_products(stream, gpu_a, gpu_b, c);
        return tira::to_host(stream, c);
    };

    // In each of these products, a and b have only one number that isn't 0: a[row][k] = 2 and b[k][column] = 3. So the product
    // has a 6 in this row and this column, and zeros everywhere else.
    const half two = __float2half(2.0f), three = __float2half(3.0f), zero = __float2half(0.0f);
    std::vector<half> a(1024 * 128, zero), b(1024 * 64, zero);
    Floats want(1024 * 128, 0.0f);
    for (std::size_t p = 0; p < 1024; ++p) {
        const std::size_t row = p / 64, k = p / 8 % 8, column = p % 8;
        a[p * 128 + row * 8 + k] = two;
        b[p * 64 + k * 8 + column] = three;
        want[p * 128 + row * 8 + column] = 6;
    }
    const Floats got = run(a, b);
    for (std::size_t p = 0; p < 1024; ++p) {
        const Floats c(got.begin() + static_cast<std::ptrdiff_t>(p * 128), got.begin() + static_cast<std::ptrdiff_t>(p * 128 + 128));
        const Floats right(want.begin() + static_cast<std::ptrdiff_t>(p * 128), want.begin() + static_cast<std::ptrdiff_t>(p * 128 + 128));
        const std::string only = "a[" + std::to_string(p / 64) + "][" + std::to_string(p / 8 % 8) + "] = 2, b[" + std::to_string(p / 8 % 8) + "][" + std::to_string(p % 8) + "] = 3";
        CAPTURE(only);
        REQUIRE(difference(c, right, 8) == "");
    }

    Rng rng(3);
    for (const std::size_t many : {1, 2, 7, 8, 9, 100, 1001}) {
        CAPTURE(many);
        const auto x = integers<half>(many * 128, 9, rng), y = integers<half>(many * 64, 9, rng);
        Floats products;
        for (std::size_t p = 0; p < many; ++p) {
            const std::vector<half> xp(x.begin() + static_cast<std::ptrdiff_t>(p * 128), x.begin() + static_cast<std::ptrdiff_t>(p * 128 + 128));
            const std::vector<half> yp(y.begin() + static_cast<std::ptrdiff_t>(p * 64), y.begin() + static_cast<std::ptrdiff_t>(p * 64 + 64));
            products.append_range(product_on_host({16, 8, 8}, xp, yp));
        }
        CHECK(difference(run(x, y), products, 8) == "");
    }
}

TEST_CASE("task4 multiply_two_buffers") { check_products<half>(multiply_two_buffers, 4); }

TEST_CASE("task5 from_e4m3") {
    constexpr float one = from_e4m3(0x38), largest = from_e4m3(0x7e);  // in constant expressions
    CHECK(one == 1.0f);
    CHECK(largest == 448.0f);
    for (int code = 0; code < 256; ++code) {
        CAPTURE(code);
        const float value = from_e4m3(static_cast<std::uint8_t>(code));
        const int e = code >> 3 & 15, m = code & 7;
        if (e == 15 && m == 7) {
            CHECK(std::isnan(value));
            continue;
        }
        const double size = e > 0 ? std::ldexp(1 + m / 8.0, e - 7) : std::ldexp(m / 8.0, -6);
        CHECK(std::abs(value) == static_cast<float>(size));
        CHECK(std::signbit(value) == (code >= 128));
    }
    cuda::stream stream{tira::gpu()};
    CHECK(check_from_e4m3_on_gpu(stream));
}

TEST_CASE("task5 to_e4m3") {
    constexpr std::uint8_t one = to_e4m3(1.0f), largest = to_e4m3(448.0f);  // in constant expressions
    CHECK(one == 0x38);
    CHECK(largest == 0x7e);
    CHECK(to_e4m3(0.0f) == 0);
    CHECK(to_e4m3(-0.0f) == 0x80);
    CHECK(to_e4m3(1.0625f) == 0x38);      // in the middle between 1 and 1.125
    CHECK(to_e4m3(1.1875f) == 0x3a);      // in the middle between 1.125 and 1.25
    CHECK(to_e4m3(1.9999f) == 0x40);      // 2
    CHECK(to_e4m3(0.0009f) == 0);         // the smallest number above 0 is 0.001953125
    CHECK(to_e4m3(0.001953125f) == 1);
    CHECK(to_e4m3(449.0f) == 0x7e);
    CHECK(to_e4m3(-1e30f) == 0xfe);
    CHECK(to_e4m3(std::numeric_limits<float>::infinity()) == 0x7e);
    CHECK((to_e4m3(std::numeric_limits<float>::quiet_NaN()) & 0x7f) == 0x7f);
    for (int code = 0; code < 256; ++code) {
        if ((code & 0x7f) == 0x7f) continue;
        CAPTURE(code);
        CHECK(to_e4m3(from_e4m3(static_cast<std::uint8_t>(code))) == code);
    }
    // Your function against the one of CUDA, on the GPU and for all 2^32 floats. (In the preset gpu-debug, only for some of them.)
    cuda::stream stream{tira::gpu()};
    for (std::uint64_t part = 0; part < 16; ++part) {
        const auto different = compare_e4m3(stream, static_cast<std::uint32_t>(part << 28), tira::checked ? 1 << 24 : 1 << 28);
        CAPTURE(different.example);
        CHECK(different.count == 0);
    }
}

TEST_CASE("task6 quantize") {
    cuda::stream stream{tira::gpu()};
    const auto check = [&](const Floats& in) {
        std::vector<std::int8_t> values(in.size()), exponents(in.size() / 32);
        for (std::size_t block = 0; block < exponents.size(); ++block) {
            float most = 0;
            for (std::size_t p = block * 32; p < block * 32 + 32; ++p) most = std::max(most, std::abs(in[p]));
            int e = -60;
            while (std::ldexp(127.0, e) < most) ++e;
            exponents[block] = static_cast<std::int8_t>(e);
            for (std::size_t p = block * 32; p < block * 32 + 32; ++p) values[p] = static_cast<std::int8_t>(std::nearbyint(std::ldexp(static_cast<double>(in[p]), -e)));
        }
        const auto gpu_in = tira::to_gpu(stream, in);
        auto got_values = tira::to_gpu(stream, std::vector<std::int8_t>(in.size(), 77)), got_exponents = tira::to_gpu(stream, std::vector<std::int8_t>(in.size() / 32, 77));
        quantize(stream, gpu_in, got_values, got_exponents);
        const auto e = tira::to_host(stream, got_exponents), v = tira::to_host(stream, got_values);
        const auto wrong_exponent = std::ranges::mismatch(e, exponents).in1 - e.begin(), wrong_value = std::ranges::mismatch(v, values).in1 - v.begin();
        CAPTURE(in.size());
        CHECK(wrong_exponent == std::ssize(e));  // the first block with a wrong exponent
        CHECK(wrong_value == std::ssize(v));     // the first number with a wrong value
    };
    Floats special(32 * 8, 0.0f);          // block 0 has only zeros
    special[40] = 127, special[41] = 0.5f, special[42] = 1.5f, special[43] = -2.5f;  // exactly 127 * 2^0, and numbers in the middle
    special[70] = -127.00001f;             // a little too large for the exponent 0
    special[100] = 63.5f, special[101] = 0.25f;  // 127 * 2^-1
    special[150] = std::ldexp(1.0f, 60);
    special[180] = std::ldexp(1.0f, -62), special[181] = std::ldexp(1.0f, -60);  // the exponent can't be smaller than -60
    special[200] = 64, special[201] = 63.4999f;
    special[230] = 1e-30f;
    check(special);
    Rng rng(6);
    std::normal_distribution<float> normal;
    for (const std::size_t blocks : {1, 2, 7, 8, 9, 1000, tira::checked ? 2000 : 100'003}) {
        Floats in(blocks * 32);
        for (std::size_t p = 0; p < in.size(); p += 32) {
            const int scale = static_cast<int>(rng() % 100) - 50;
            for (std::size_t i = p; i < p + 32; ++i) in[i] = std::ldexp(normal(rng), scale);
        }
        check(in);
    }
}

TEST_CASE("task6 multiply_blocks") {
    cuda::stream stream{tira::gpu()};
    Rng rng(66);
    std::vector<Shape> shapes{{256, 256, 64}, {512, 256, 192}, {256, 512, 128}};
    if (!tira::checked) shapes.insert(shapes.end(), {{768, 512, 1024}, {256, 1280, 2048}});
    for (const auto& [rows, columns, depth] : shapes) {
        CAPTURE(rows);
        CAPTURE(columns);
        CAPTURE(depth);
        const auto m = static_cast<std::size_t>(rows), n = static_cast<std::size_t>(columns), k = static_cast<std::size_t>(depth);
        const auto random = [&](std::size_t count, int least, int most) {
            std::vector<std::int8_t> v(count);
            for (auto& x : v) x = static_cast<std::int8_t>(static_cast<int>(rng() % static_cast<unsigned>(most - least + 1)) + least);
            return v;
        };
        const auto a = random(m * k, -127, 127), b = random(n * k, -127, 127), ea = random(m * k / 32, -9, 6), eb = random(n * k / 32, -5, 5);
        Floats want(m * n), sizes(m * n);
#pragma omp parallel for
        for (std::size_t i = 0; i < m; ++i)
            for (std::size_t j = 0; j < n; ++j) {
                double sum = 0, total = 0;
                for (std::size_t block = 0; block < k / 32; ++block) {
                    int part = 0;
                    for (std::size_t e = block * 32; e < block * 32 + 32; ++e) part += a[i * k + e] * b[j * k + e];
                    const double scaled = std::ldexp(static_cast<double>(part), ea[i * k / 32 + block] + eb[j * k / 32 + block]);
                    sum += scaled, total += std::abs(scaled);
                }
                want[i * n + j] = static_cast<float>(sum), sizes[i * n + j] = static_cast<float>(total);
            }
        const auto gpu_a = tira::to_gpu(stream, a), gpu_b = tira::to_gpu(stream, b), gpu_ea = tira::to_gpu(stream, ea), gpu_eb = tira::to_gpu(stream, eb);
        auto c = tira::to_gpu(stream, Floats(m * n, 7777.0f));
        multiply_blocks(stream, {rows, columns, depth}, {gpu_a, gpu_ea}, {gpu_b, gpu_eb}, c);
        Floats got = tira::to_host(stream, c);
        for (std::size_t p = 0; p < got.size(); ++p)
            if (std::abs(got[p] - want[p]) <= 1e-5f * sizes[p]) got[p] = want[p];  // small errors are fine
        CHECK(difference(got, want, n) == "");
    }
}

namespace {

// The places of all elements.
std::vector<int> places(const Layout& layout) {
    std::vector<int> result(static_cast<std::size_t>(size(layout)));
    for (int i = 0; i < size(layout); ++i) result[static_cast<std::size_t>(i)] = place(layout, i);
    return result;
}

// The same from the definition: one loop in another for each mode, and the first mode is the loop inside.
std::vector<int> places_by_definition(const Layout& layout) {
    std::vector<int> result{0};
    for (int m = 0; m < layout.count; ++m) {
        std::vector<int> longer;
        for (int c = 0; c < layout.modes[m].size; ++c)
            for (const int p : result) longer.push_back(p + c * layout.modes[m].step);
        result = longer;
    }
    return result;
}

std::string text(const Layout& layout) {
    std::string sizes, steps;
    for (int m = 0; m < layout.count; ++m) {
        sizes += (m > 0 ? "," : "") + std::to_string(layout.modes[m].size);
        steps += (m > 0 ? "," : "") + std::to_string(layout.modes[m].step);
    }
    return "(" + sizes + "):(" + steps + ")";
}

// Some small sizes whose product is `elements`, and the steps that they have if the places are 0, 1, 2, ...
std::vector<Mode> factors(Rng& rng, int most, int& elements) {
    std::vector<Mode> list;
    elements = 1;
    for (const int many = 1 + static_cast<int>(rng() % static_cast<unsigned>(most)); static_cast<int>(list.size()) < many;) {
        const int size = std::vector{2, 2, 2, 3, 4, 5}[rng() % 6];
        list.push_back({size, elements});
        elements *= size;
    }
    return list;
}

}  // namespace

TEST_CASE("task7 place") {
    constexpr Layout example{{3, 10}, {2, 1}};
    static_assert(size(example) == 6);
    static_assert([] {
        Layout a{{8, 1}, {99, 7}};
        a.count = 1;
        return a == Layout{{8, 1}};
    }());
    constexpr int fourth = place(example, 4);  // in a constant expression
    CHECK(fourth == 11);
    CHECK(place(Layout{}, 0) == 0);
    Rng rng(7);
    for (int round = 0; round < 500; ++round) {
        Layout layout;
        for (auto many = rng() % 6; many > 0; --many) layout.append({1 + static_cast<int>(rng() % 5), static_cast<int>(rng() % 100)});
        CAPTURE(text(layout));
        REQUIRE(places(layout) == places_by_definition(layout));
    }
}

TEST_CASE("task7 simplify") {
    constexpr Layout simple = simplify({{2, 1}, {4, 2}});  // in a constant expression
    CHECK(simple == Layout{{8, 1}});                       // the places 0, 1, 2, ..., 7
    CHECK(simplify({{2, 1}, {1, 77}, {6, 2}}) == Layout{{12, 1}});
    CHECK(simplify({{4, 16}, {2, 1}}) == Layout{{4, 16}, {2, 1}});
    CHECK(simplify({{1, 5}, {1, 3}}) == Layout{});
    CHECK(simplify({{3, 7}, {5, 21}, {2, 1}, {3, 2}}) == Layout{{15, 7}, {6, 1}});
    Rng rng(77);
    for (int round = 0; round < 500; ++round) {
        // Each mode of the smallest layout is divided into some modes, and there are modes with one element between them.
        Layout smallest, layout;
        for (auto many = rng() % 4; many > 0; --many) {
            const Mode last = smallest.count > 0 ? smallest.modes[smallest.count - 1] : Mode{};
            int elements = 1, step = static_cast<int>(rng() % 50);
            const auto parts = factors(rng, 3, elements);
            if (smallest.count > 0 && step == last.size * last.step) ++step;
            smallest.append({elements, step});
            for (const Mode& part : parts) {
                if (rng() % 3 == 0) layout.append({1, static_cast<int>(rng() % 50)});
                layout.append({part.size, part.step * step});
            }
        }
        CAPTURE(text(layout));
        CAPTURE(text(simplify(layout)));
        REQUIRE(simplify(layout) == smallest);
    }
}

TEST_CASE("task7 compose") {
    // The example in the documentation of CuTe: (6,2):(8,2) after (4,3):(3,1) is ((2,2),3):((24,2),8).
    constexpr Layout composed = compose({{6, 8}, {2, 2}}, {{4, 3}, {3, 1}});  // in a constant expression
    CHECK(simplify(composed) == Layout{{2, 24}, {2, 2}, {3, 8}});
    Rng rng(777);
    for (int round = 0; round < 1000; ++round) {
        // The elements of `a` in groups, and b goes through some of these groups in another order.
        int elements = 1;
        const auto parts = factors(rng, 6, elements);
        Layout a, b;
        for (std::size_t p = 0; p < parts.size();) {
            const std::size_t end = p + 1 + rng() % std::min<std::size_t>(3, parts.size() - p);
            int size = 1;
            for (; p < end; ++p) size *= parts[p].size;
            a.append({size, 1 + static_cast<int>(rng() % 100)});
        }
        std::vector<Mode> chosen;
        for (std::size_t p = 0; p < parts.size();) {
            const std::size_t end = p + 1 + rng() % std::min<std::size_t>(3, parts.size() - p);
            Mode mode{1, parts[p].step};
            for (; p < end; ++p) mode.size *= parts[p].size;
            if (rng() % 4 != 0) chosen.push_back(mode);
        }
        std::ranges::shuffle(chosen, rng);
        for (const Mode& mode : chosen) b.append(mode);
        const Layout r = compose(a, b);
        CAPTURE(text(a));
        CAPTURE(text(b));
        CAPTURE(text(r));
        std::vector<int> want;
        const auto of_a = places_by_definition(a);
        for (const int p : places_by_definition(b)) want.push_back(of_a[static_cast<std::size_t>(p)]);
        REQUIRE(places_by_definition(r) == want);
    }
}

TEST_CASE("task7 inverse") {
    constexpr Layout inv = inverse({{3, 2}, {2, 1}});  // in a constant expression
    CHECK(simplify(inv) == Layout{{2, 3}, {3, 1}});    // the transpose of a matrix with 2 x 3 numbers
    cuda::stream stream{tira::gpu()};
    CHECK(check_layout_on_gpu(stream));
    Rng rng(7777);
    for (int round = 0; round < 500; ++round) {
        int elements = 1;
        auto parts = factors(rng, 6, elements);
        std::ranges::shuffle(parts, rng);
        Layout layout;
        for (const Mode& part : parts) layout.append(part);
        const Layout r = inverse(layout);
        CAPTURE(text(layout));
        CAPTURE(text(r));
        REQUIRE(size(r) == elements);
        const auto there = places_by_definition(layout), back = places_by_definition(r);
        for (int i = 0; i < elements; ++i) REQUIRE(back[static_cast<std::size_t>(there[static_cast<std::size_t>(i)])] == i);
    }
}

TEST_CASE("task8 multiply_fast") {
    check_products<half>(multiply_fast, 8);
    Rng rng(88);
    if (!tira::checked) check_product<half>({2048, 1792, 1088}, integers<half>(2048 * 1088, 3, rng), integers<half>(1088 * 1792, 3, rng), multiply_fast);
}
