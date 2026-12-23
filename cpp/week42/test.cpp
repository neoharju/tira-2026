// Tests for week 42. Run one task: ./w42_test --test-case="task1*"
#include <doctest/doctest.h>

#include <algorithm>
#include <cstdint>
#include <numeric>
#include <random>
#include <set>
#include <string>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w42;

namespace {

using Rng = std::mt19937_64;

std::vector<std::uint32_t> random_values(std::size_t n, Rng& rng) {
    std::vector<std::uint32_t> values(n);
    for (auto& v : values) v = static_cast<std::uint32_t>(rng());
    return values;
}

// Small sizes, sizes around the ones of a warp, of a block and of its tile, and a larger one.
std::vector<std::size_t> sizes() {
    std::vector<std::size_t> s{1, 2, 31, 32, 33, 255, 256, 257, 1000, 3839, 3840, 3841, 4095, 4096, 4097, 20'000, 65'537, 100'003};
    if (!tira::checked) s.insert(s.end(), {std::size_t{1'000'000}, std::size_t{5'000'011}});
    return s;
}

std::vector<std::uint32_t> exclusive_scan(const std::vector<std::uint32_t>& in) {
    std::vector<std::uint32_t> out(in.size());
    std::exclusive_scan(in.begin(), in.end(), out.begin(), 0u);
    return out;
}

}  // namespace

TEST_CASE("task1 count_sectors") {
    std::vector<std::uint64_t> addresses(32);
    std::iota(addresses.begin(), addresses.end(), 0);
    CHECK(count_sectors(addresses, 1) == 1);
    for (auto& a : addresses) a *= 4;
    CHECK(count_sectors(addresses, 4) == 4);          // 32 floats next to each other
    for (auto& a : addresses) a += 8;
    CHECK(count_sectors(addresses, 4) == 5);          // the same, but they don't begin at a sector
    std::ranges::reverse(addresses);
    CHECK(count_sectors(addresses, 4) == 5);          // the order of the lanes doesn't matter
    for (std::size_t i = 0; i < 32; ++i) addresses[i] = 4096 + 32 * i;
    CHECK(count_sectors(addresses, 4) == 32);         // one member of a struct with 32 bytes
    CHECK(count_sectors(std::vector<std::uint64_t>(32, 64), 8) == 1);
    CHECK(count_sectors(std::vector<std::uint64_t>(64, 64), 8) == 2);  // two warps don't share a load
    CHECK(count_sectors(std::vector<std::uint64_t>(32, no_load), 8) == 0);
    CHECK(count_sectors({}, 4) == 0);

    Rng rng(1);
    for (int round = 0; round < 200; ++round) {
        const int bytes = 1 << rng() % 5;
        const std::uint64_t base = std::uint64_t{1} << rng() % 45, range = 1 + rng() % 200;
        std::vector<std::uint64_t> random(rng() % 200);
        for (auto& a : random) a = rng() % 8 == 0 ? no_load : (base + rng() % range) * static_cast<std::uint64_t>(bytes);
        std::uint64_t expected = 0;
        std::set<std::uint64_t> warp;
        for (std::size_t i = 0; i < random.size(); ++i) {
            if (i % 32 == 0) expected += warp.size(), warp.clear();
            if (random[i] != no_load) warp.insert(random[i] >> 5);
        }
        CHECK(count_sectors(random, bytes) == expected + warp.size());
    }
}

TEST_CASE("task2 transpose") {
    cuda::stream stream{tira::gpu()};
    Rng rng(2);
    for (const auto& [width, height] : {std::pair{1, 1}, {32, 32}, {33, 31}, {1, 1000}, {1000, 1}, {64, 96}, {250, 333}, {tira::checked ? 100 : 2000, 1100}}) {
        CAPTURE(width);
        CAPTURE(height);
        const auto w = static_cast<std::size_t>(width), h = static_cast<std::size_t>(height);
        const auto in = random_values(w * h, rng);
        std::vector<std::uint32_t> expected(w * h);
        for (std::size_t y = 0; y < h; ++y)
            for (std::size_t x = 0; x < w; ++x) expected[x * h + y] = in[y * w + x];
        const auto gpu_in = tira::to_gpu(stream, in);
        auto out = tira::to_gpu(stream, std::vector<std::uint32_t>(w * h, 7));
        transpose(stream, gpu_in, width, height, out);
        CHECK((tira::to_host(stream, out) == expected));
    }
}

TEST_CASE("task3 sum") {
    cuda::stream stream{tira::gpu()};
    Rng rng(3);
    CHECK(sum(stream, {}) == 0);
    for (const std::size_t n : sizes()) {
        CAPTURE(n);
        const auto values = random_values(n, rng);
        CHECK(sum(stream, tira::to_gpu(stream, values)) == std::accumulate(values.begin(), values.end(), std::uint64_t{0}));
    }
    CHECK(sum(stream, tira::to_gpu(stream, std::vector<std::uint32_t>(100'000, ~0u))) == 100'000 * std::uint64_t{~0u});
}

TEST_CASE("task4 best_sum") {
    cuda::stream stream{tira::gpu()};
    const auto check = [&](const std::vector<std::int32_t>& values) {
        // The algorithm of chapter 3.
        std::int64_t best = values[0], here = values[0];
        for (std::size_t i = 1; i < values.size(); ++i) {
            here = std::max<std::int64_t>(values[i], here + values[i]);
            best = std::max(best, here);
        }
        CAPTURE(values.size());
        CHECK(best_sum(stream, tira::to_gpu(stream, values)) == best);
    };
    check({3, -5, 4, -1, 2, 1, -6, 5, -2});
    check({-7});
    check({-7, -3, -9});
    Rng rng(4);
    for (const std::size_t n : sizes()) {
        std::vector<std::int32_t> values(n);
        for (auto& v : values) v = static_cast<std::int32_t>(rng() % 2001) - 1000;  // positive and negative numbers
        check(values);
        for (auto& v : values) v = static_cast<std::int32_t>(rng());  // very large ones
        check(values);
        for (auto& v : values) v = -1 - static_cast<std::int32_t>(rng() % 1'000'000);  // only negative ones
        check(values);
        std::ranges::fill(values, -1'000'000);  // the best sublist goes over the ends of some blocks
        std::fill(values.begin() + static_cast<std::ptrdiff_t>(n / 5), values.begin() + static_cast<std::ptrdiff_t>(n - n / 7), 1);
        check(values);
    }
    check(std::vector<std::int32_t>(100'000, 2'000'000'000));
}

TEST_CASE("task5 scan") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5);
    scan(stream, {}, {});
    for (const std::size_t n : sizes()) {
        CAPTURE(n);
        const auto in = random_values(n, rng);
        const auto gpu_in = tira::to_gpu(stream, in);
        auto out = tira::to_gpu(stream, std::vector<std::uint32_t>(n, 7));
        scan(stream, gpu_in, out);
        CHECK((tira::to_host(stream, out) == exclusive_scan(in)));
        CHECK((tira::to_host(stream, gpu_in) == in));
    }
}

TEST_CASE("task6 scan_in_one_pass") {
    cuda::stream stream{tira::gpu()};
    Rng rng(6);
    scan_in_one_pass(stream, {}, {});
    for (const std::size_t n : sizes()) {
        CAPTURE(n);
        const auto in = random_values(n, rng);
        const auto gpu_in = tira::to_gpu(stream, in);
        auto out = tira::to_gpu(stream, std::vector<std::uint32_t>(n, 7));
        scan_in_one_pass(stream, gpu_in, out);
        CHECK((tira::to_host(stream, out) == exclusive_scan(in)));
    }
    // Many runs: the blocks can come in a different order each time.
    const auto in = random_values(tira::checked ? 50'000 : 1'000'000, rng);
    const auto expected = exclusive_scan(in);
    const auto gpu_in = tira::to_gpu(stream, in);
    auto out = tira::gpu_buffer<std::uint32_t>(stream, in.size());
    int wrong = 0;
    for (int round = 0; round < (tira::checked ? 3 : 100); ++round) {
        cuda::fill_bytes(stream, out, 0xAB);
        scan_in_one_pass(stream, gpu_in, out);
        wrong += tira::to_host(stream, out) != expected;
    }
    CHECK(wrong == 0);
}

TEST_CASE("task7 filter") {
    cuda::stream stream{tira::gpu()};
    Rng rng(7);
    CHECK(filter(stream, {}, 5, {}) == 0);
    for (const std::size_t n : sizes()) {
        const auto in = random_values(n, rng);
        const auto gpu_in = tira::to_gpu(stream, in);
        for (const std::uint32_t limit : {0u, 1u << 25, 1u << 31, ~0u}) {
            CAPTURE(n);
            CAPTURE(limit);
            std::vector<std::uint32_t> expected;
            std::ranges::copy_if(in, std::back_inserter(expected), [&](std::uint32_t x) { return x < limit; });
            auto out = tira::to_gpu(stream, std::vector<std::uint32_t>(n, 7));
            const std::size_t size = filter(stream, gpu_in, limit, out);
            REQUIRE(size == expected.size());
            auto got = tira::to_host(stream, out);
            got.resize(size);
            CHECK((got == expected));
        }
    }
}

TEST_CASE("task8 depths") {
    cuda::stream stream{tira::gpu()};
    const auto check = [&](const std::string& text) {
        std::vector<std::int32_t> expected(text.size());
        const bool right = baseline::depths(text, expected);
        const std::vector<char> characters(text.begin(), text.end());
        auto depth = tira::to_gpu(stream, std::vector<std::int32_t>(text.size(), -7));
        CHECK(depths(stream, tira::to_gpu(stream, characters), depth) == right);
        if (right) CHECK((tira::to_host(stream, depth) == expected));
    };
    auto depth = tira::gpu_buffer<std::int32_t>(stream, 8);
    REQUIRE(depths(stream, tira::to_gpu(stream, std::vector<char>{'a', '(', 'b', '[', 'c', ']', 'd', ')'}), depth));
    CHECK((tira::to_host(stream, depth) == std::vector<std::int32_t>{0, 1, 1, 2, 2, 2, 1, 1}));
    for (const char* text : {"", "a", "()", ")(", "(", ")", "([)]", "(a)(b)", "())(()", "((())", "(()))", "no brackets"}) {
        CAPTURE(text);
        check(text);
    }
    Rng rng(8);
    for (const std::size_t n : sizes()) {
        // A random text that is right, and then the same text with one mistake.
        std::string text;
        std::size_t open = 0;
        while (text.size() + open < n) {
            const auto r = rng() % 8;
            if (r < 2 && text.size() + open + 2 <= n) text += r == 0 ? '(' : '[', ++open;
            else if (r < 4 && open > 0) text += r == 2 ? ')' : ']', --open;
            else text += 'x';
        }
        text.append(open, ')');
        CAPTURE(n);
        check(text);
        text[rng() % n] = rng() % 2 ? '(' : ')';
        check(text);
    }
}
