// Tests for week 47. Run one task: ./w47_test --test-case="task1*"
#include <doctest/doctest.h>

#include <algorithm>
#include <cstdint>
#include <limits>
#include <map>
#include <numeric>
#include <random>
#include <string>
#include <utility>
#include <vector>

#include "gpu.hpp"
#include "table.hpp"
#include "tasks.hpp"

using namespace w47;

namespace {

using Rng = std::mt19937_64;
using Values = std::vector<std::int32_t>;
using Numbers = std::vector<std::uint32_t>;
using Texts = std::vector<std::string>;

constexpr std::int32_t smallest = std::numeric_limits<std::int32_t>::min(), largest = std::numeric_limits<std::int32_t>::max();

bool bit(const Numbers& bits, std::size_t row) { return bits[row / 32] >> row % 32 & 1; }

// Bits for some of the rows. The bits after the last row are 0.
template <class Condition>
Numbers bits_for(std::size_t rows, Condition condition) {
    Numbers bits(words_for(rows));
    for (std::size_t row = 0; row < rows; ++row) bits[row / 32] |= std::uint32_t{condition(row)} << row % 32;
    return bits;
}

std::vector<std::size_t> sizes() {
    if (tira::checked) return {0, 1, 31, 32, 33, 1000, 5001};
    return {0, 1, 31, 32, 33, 1000, 5001, 65'536, 300'007};
}

struct Example {
    std::string name;
    Values values;
    Numbers valid;
    GpuColumn on_gpu(cuda::stream_ref stream) const { return {stream, values, valid}; }
};

// Columns with this number of rows.
std::vector<Example> columns(std::size_t rows, std::uint64_t seed) {
    return {{"small numbers, 90 % valid", random_values(rows, -100, 100, seed), random_bits(rows, 0.9, seed + 1)},
            {"all numbers, all valid", random_values(rows, smallest, largest, seed + 2), random_bits(rows, 1, 0)},
            {"no row has a value", random_values(rows, 0, 10, seed + 3), random_bits(rows, 0, 0)}};
}

}  // namespace

// ------------------------------------------------------------------- Task 1

TEST_CASE("task1: a filter for one column") {
    cuda::stream stream{tira::gpu()};
    const std::vector<std::pair<std::int32_t, std::int32_t>> ranges{{-20, 35}, {0, 1}, {5, 5}, {50, -50}, {smallest, largest}, {smallest, 0}, {0, largest}, {-2'000'000'000, 2'000'000'000}};
    for (const std::size_t rows : sizes())
        for (const Example& column : columns(rows, rows)) {
            CAPTURE(column.name);
            CAPTURE(rows);
            const GpuColumn on_gpu = column.on_gpu(stream);
            for (const auto& [low, high] : ranges) {
                CAPTURE(low);
                CAPTURE(high);
                const Numbers before = random_bits(rows, 0.7, rows + 9);
                auto selected = tira::to_gpu(stream, before);
                filter(stream, on_gpu.view(), low, high, selected);
                CHECK((tira::to_host(stream, selected) == bits_for(rows, [&](std::size_t r) { return bit(before, r) && bit(column.valid, r) && low <= column.values[r] && column.values[r] < high; })));
            }
        }
}

TEST_CASE("task1: a sum of products") {
    cuda::stream stream{tira::gpu()};
    const auto check = [&](const Example& a, const Example& b, const Numbers& selected) {
        CAPTURE(a.name);
        CAPTURE(b.name);
        CAPTURE(a.values.size());
        std::uint64_t sum = 0;
        std::int64_t rows = 0;
        for (std::size_t r = 0; r < a.values.size(); ++r)
            if (bit(selected, r) && bit(a.valid, r) && bit(b.valid, r)) sum += static_cast<std::uint64_t>(std::int64_t{a.values[r]} * b.values[r]), ++rows;
        const Total total = sum_of_products(stream, a.on_gpu(stream).view(), b.on_gpu(stream).view(), tira::to_gpu(stream, selected));
        CHECK(total.sum == static_cast<std::int64_t>(sum));
        CHECK(total.rows == rows);
    };
    for (const std::size_t rows : sizes())
        for (const Example& a : columns(rows, rows))
            for (const Example& b : columns(rows, rows + 100)) {
                if (a.name[0] == 'a' && b.name[0] == 'a') continue;  // the sum could be too large for 64 bits
                check(a, b, random_bits(rows, 0.3, rows));
                check(a, b, random_bits(rows, 0.001, rows));
            }
    // Large products: each of them is about 2^60, and all of them have the same sign.
    check({"large", Values(7, 1'000'000'000), {127}}, {"large", Values(7, 1'100'000'000), {127}}, {0b1011101});
}

// ------------------------------------------------------------------- Task 2

TEST_CASE("task2: copy the selected rows") {
    cuda::stream stream{tira::gpu()};
    for (const std::size_t rows : sizes()) {
        const std::vector<Example> all = columns(rows, rows);
        const std::vector<std::pair<std::string, Numbers>> selections{
            {"no row", random_bits(rows, 0, 1)}, {"1 % of the rows", random_bits(rows, 0.01, 2)}, {"half of the rows", random_bits(rows, 0.5, 3)}, {"nearly all rows", random_bits(rows, 0.98, 4)}, {"all rows", random_bits(rows, 1, 5)},
            {"only the rows at the beginning", bits_for(rows, [&](std::size_t r) { return r < rows / 7; })}, {"every third row", bits_for(rows, [](std::size_t r) { return r % 3 == 1; })}};
        for (const auto& [name, selected] : selections)
            for (const std::size_t many : {std::size_t{1}, all.size()}) {
                CAPTURE(rows);
                CAPTURE(name);
                CAPTURE(many);
                std::vector<GpuColumn> in, out;
                std::vector<Column> from;
                std::vector<NewColumn> to;
                for (std::size_t c = 0; c < many; ++c) in.push_back(all[c].on_gpu(stream)), out.emplace_back(stream, Values(rows, 7), Numbers(words_for(rows), 0xdeadbeef));
                for (std::size_t c = 0; c < many; ++c) from.push_back(in[c].view()), to.push_back(out[c].new_view());
                std::vector<std::size_t> kept;
                for (std::size_t r = 0; r < rows; ++r)
                    if (bit(selected, r)) kept.push_back(r);
                REQUIRE(copy_rows(stream, from, tira::to_gpu(stream, selected), to) == kept.size());
                for (std::size_t c = 0; c < many; ++c) {
                    const Values values = tira::to_host(stream, out[c].values);
                    Numbers valid = tira::to_host(stream, out[c].valid);
                    valid.resize(words_for(kept.size()));
                    CHECK((valid == bits_for(kept.size(), [&](std::size_t i) { return bit(all[c].valid, kept[i]); })));
                    std::size_t wrong = 0;
                    for (std::size_t i = 0; i < kept.size(); ++i) wrong += bit(all[c].valid, kept[i]) && values[i] != all[c].values[kept[i]];
                    CHECK(wrong == 0);
                }
            }
    }
}

// ------------------------------------------------------------------- Task 3

namespace {

std::string random_text(std::size_t length, Rng& rng) {
    std::string text(length, ' ');
    for (char& c : text) c = static_cast<char>(rng());
    return text;
}

}  // namespace

TEST_CASE("task3: copy some of the strings") {
    cuda::stream stream{tira::gpu()};
    Rng rng(3);
    const auto check = [&](const std::string& name, const Texts& strings, const Numbers& rows) {
        CAPTURE(name);
        CAPTURE(strings.size());
        CAPTURE(rows.size());
        const GpuStrings on_gpu = to_gpu(stream, strings);
        const GpuStrings copied = copy_strings(stream, on_gpu.view(), tira::to_gpu(stream, rows));
        REQUIRE(copied.offsets.size() == rows.size() + 1);
        std::size_t characters = 0;
        for (const std::uint32_t r : rows) characters += strings[r].size();
        CHECK(copied.chars.size() == characters);
        const Texts got = to_host(stream, copied);
        std::size_t wrong = 0;
        for (std::size_t i = 0; i < rows.size(); ++i) wrong += got[i] != strings[rows[i]];
        CHECK(wrong == 0);
    };
    const auto some = [&](std::size_t many, std::size_t strings) {
        Numbers rows(many);
        for (auto& r : rows) r = static_cast<std::uint32_t>(rng() % strings);
        return rows;
    };
    check("no strings", {}, {});
    check("no rows", {"one", "two"}, {});
    check("one string", {"x"}, {0});
    check("only empty strings", Texts(1000), some(5000, 1000));
    check("the same row again and again", {"a", "", "the string of all rows", "b"}, Numbers(3000, 2));
    for (const std::size_t n : tira::checked ? std::vector<std::size_t>{10, 700} : std::vector<std::size_t>{10, 700, 40'000}) {
        Texts strings(n);
        for (auto& s : strings) s = random_text(rng() % 20, rng);
        check("short strings", strings, some(2 * n, n));
        for (std::size_t i = 0; i < n; ++i) strings[i] = i % 50 == 7 ? random_text(rng() % 3000, rng) : std::string();
        check("many empty strings and a few long ones", strings, some(n, n));
        Numbers all(n);
        std::iota(all.begin(), all.end(), 0u);
        check("all rows", strings, all);
        check("comments", random_comments(n, n), some(n / 2, n));
    }
    check("one very long string", {"before", random_text(tira::checked ? 20'000 : 1'000'000, rng), "after"}, {2, 1, 0, 1});
}

// ------------------------------------------------------------------- Task 4

TEST_CASE("task4: the values of a packed column") {
    cuda::stream stream{tira::gpu()};
    const auto check = [&](const std::string& name, const Values& column) {
        CAPTURE(name);
        CAPTURE(column.size());
        const GpuPacked packed = pack(stream, column);
        auto values = tira::to_gpu(stream, Values(column.size(), 7));
        unpack(stream, packed.view(), values);
        CHECK((tira::to_host(stream, values) == column));
    };
    for (const std::size_t rows : sizes()) {
        check("small numbers", random_values(rows, 0, 50, rows));
        check("the largest and the smallest numbers", random_values(rows, smallest, largest, rows));
        check("only one number", Values(rows, -77));
        Values sorted = random_values(rows, -1'000'000, 1'000'000'000, rows);
        std::ranges::sort(sorted);
        check("sorted", sorted);
        std::ranges::reverse(sorted);
        check("sorted, the largest first", sorted);
        // The numbers of each block have another size.
        Values mixed = random_values(rows, smallest, largest, rows + 1);
        for (std::size_t r = 0; r < rows; ++r) mixed[r] >>= r / block_rows % 32;
        check("another width in each block", mixed);
        // The differences are small, but the numbers go over the end of 32 bits and begin again.
        Values over(rows);
        for (std::size_t r = 0; r < rows; ++r) over[r] = static_cast<std::int32_t>(0x7fffff00u + static_cast<std::uint32_t>(3 * r));
        check("numbers that go over the end", over);
    }
}

// ------------------------------------------------------------------- Task 5

TEST_CASE("task5: groups with four aggregates") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5);
    const auto check = [&](const std::string& name, const Numbers& keys, const Values& values, std::size_t more_room) {
        CAPTURE(name);
        CAPTURE(keys.size());
        std::map<std::uint32_t, Group> expected;
        for (std::size_t r = 0; r < keys.size(); ++r) {
            Group& g = expected.try_emplace(keys[r], Group{keys[r], 0, 0, largest, smallest}).first->second;
            ++g.count, g.sum += values[r], g.min = std::min(g.min, values[r]), g.max = std::max(g.max, values[r]);
        }
        CAPTURE(expected.size());
        auto groups = tira::to_gpu(stream, std::vector<Group>(expected.size() + more_room, Group{7, 7, 7, 7, 7}));
        REQUIRE(group_by(stream, tira::to_gpu(stream, keys), tira::to_gpu(stream, values), groups) == expected.size());
        auto got = tira::to_host(stream, groups);
        got.resize(expected.size());
        std::ranges::sort(got, {}, &Group::key);
        std::size_t wrong = 0, i = 0;
        for (const auto& [key, group] : expected) wrong += got[i++] != group;
        CHECK(wrong == 0);
    };
    check("no rows", {}, {}, 5);
    check("one row", {0}, {smallest}, 0);
    const std::size_t n = tira::checked ? 6000 : 400'000;
    const Values any = random_values(n, smallest, largest, 1), small = random_values(n, -5, 5, 2);
    check("one group, and the largest value in all rows", Numbers(n, 0xfffffffe), Values(n, largest), 0);
    check("one group, and the smallest value in all rows", Numbers(n, 0), Values(n, smallest), 3);
    check("25 groups", random_keys(n, 25, 3), any, 0);
    check("25 groups, small values", random_keys(n, 25, 4), small, 100);
    check("1,500 groups", random_keys(n, 1500, 5), any, 0);
    check("very many groups", random_keys(n, static_cast<std::uint32_t>(n), 6), any, 0);
    check("very many groups, and more places than rows", random_keys(n, static_cast<std::uint32_t>(n / 2), 7), small, n);
    Numbers different(n);
    std::iota(different.begin(), different.end(), 0u);
    std::ranges::shuffle(different, rng);
    check("all keys are different", different, any, 0);
    for (auto& k : different) k = k % 3 == 0 ? unmix(k % 1000) : 5;  // keys whose hash values are small
    check("keys with neighbouring hash values", different, any, 0);
    for (std::size_t r = 0; r < n; ++r) different[r] = unmix(0xffffffffu - static_cast<std::uint32_t>(r % 3000));  // and very large ones
    check("keys for the end of a table", different, any, 0);
}

// ------------------------------------------------------------------- Task 6

TEST_CASE("task6: the pairs of a join") {
    cuda::stream stream{tira::gpu()};
    Rng rng(6);
    const auto check = [&](const std::string& name, const Numbers& small, const Numbers& large) {
        CAPTURE(name);
        CAPTURE(small.size());
        CAPTURE(large.size());
        std::map<std::uint32_t, Numbers> rows;
        for (std::uint32_t r = 0; r < small.size(); ++r) rows[small[r]].push_back(r);
        std::vector<RowPair> expected;
        for (std::uint32_t r = 0; r < large.size(); ++r)
            if (const auto found = rows.find(large[r]); found != rows.end())
                for (const std::uint32_t s : found->second) expected.push_back({s, r});
        const auto pairs = join(stream, tira::to_gpu(stream, small), tira::to_gpu(stream, large));
        REQUIRE(pairs.size() == expected.size());
        auto got = tira::to_host(stream, pairs);
        std::ranges::sort(got);
        std::ranges::sort(expected);
        CHECK((got == expected));
    };
    const auto keys = [&](std::size_t n, std::uint32_t different) {
        Numbers all(n);
        for (auto& k : all) k = static_cast<std::uint32_t>(rng() % different);
        return all;
    };
    Numbers unique(tira::checked ? 3000 : 100'000);
    std::iota(unique.begin(), unique.end(), 0u);
    std::ranges::shuffle(unique, rng);
    const auto n = static_cast<std::uint32_t>(unique.size());
    check("both are empty", {}, {});
    check("the small table is empty", {}, keys(1000, 10));
    check("the large table is empty", keys(1000, 10), {});
    check("no matches", Numbers(500, 1), Numbers(5000, 2));
    check("one pair", {0xfffffffe}, {3, 0, 0xfffffffe});
    check("each key once in the small table", unique, keys(3 * n, 2 * n));
    check("some keys several times", keys(n, n / 2), keys(2 * n, n));
    check("some keys very often", random_keys(n / 10, n / 10, 1), random_keys(n, n / 10, 1));
    check("one key in all rows", Numbers(tira::checked ? 60 : 1500, 9), Numbers(tira::checked ? 70 : 2500, 9));
    Numbers neighbours(n / 2);  // keys whose hash values are next to each other
    for (std::size_t i = 0; i < neighbours.size(); ++i) neighbours[i] = unmix(static_cast<std::uint32_t>(i / 4));
    check("keys with neighbouring hash values", neighbours, neighbours);
    for (std::size_t i = 0; i < neighbours.size(); ++i) neighbours[i] = unmix(0xffffffffu - static_cast<std::uint32_t>(i / 4));
    check("keys for the end of a table", neighbours, neighbours);
}

// ------------------------------------------------------------------- Task 7

TEST_CASE("task7: the strings with a word") {
    cuda::stream stream{tira::gpu()};
    Rng rng(7);
    const auto check = [&](const std::string& name, const Texts& strings, const Texts& words) {
        CAPTURE(name);
        CAPTURE(strings.size());
        const GpuStrings on_gpu = to_gpu(stream, strings);
        for (const std::string& word : words) {
            CAPTURE(word);
            auto selected = tira::to_gpu(stream, Numbers(words_for(strings.size()), 0xdeadbeef));
            find_word(stream, on_gpu.view(), word, selected);
            CHECK((tira::to_host(stream, selected) == bits_for(strings.size(), [&](std::size_t r) { return strings[r].contains(word); })));
        }
    };
    check("no strings", {}, {"word"});
    check("one string", {"a small green lamp"}, {"a", "lamp", "a small green lamp", "a small green lamps", "l", "x", "green ", "n l"});
    check("a word over the border of two strings", {"la", "mp", "lam", "p", "", "lamp", "clam", "", "", "p"}, {"lamp", "p", "mp"});
    check("overlapping words", {"aaa", "aaaa", "aabaa", "aabaaab", "", "a"}, {"a", "aa", "aaa", "aaaa", "aabaaab", "baa"});
    check("only empty strings", Texts(100), {"a"});
    const Texts comments = random_comments(tira::checked ? 500 : 50'000, 70);
    check("comments", comments, {"lamp", "e", "colour", "excellent smell", "never return the broken table", "XXXX", " and ", "not not not not", "sound loud sound loud"});
    Texts random(tira::checked ? 300 : 20'000);
    for (auto& s : random) {
        s = std::string(rng() % 60, 'x');
        for (char& c : s) c = "ab\xc3\xa4"[rng() % 4];  // some characters are negative numbers
    }
    Texts words;
    for (std::size_t length = 1; length <= 32; ++length) {
        const std::string& s = *std::ranges::find_if(random.begin() + static_cast<std::ptrdiff_t>(rng() % (random.size() / 2)), random.end(), [&](const std::string& x) { return x.size() >= length; });
        words.push_back(s.substr(rng() % (s.size() - length + 1), length));
        words.push_back(s.substr(0, length));                // the beginning of a string
        words.push_back(s.substr(s.size() - length));        // the end of a string
        words.push_back(words.back());
        words.back().back() = words.back().back() == 'a' ? 'b' : 'a';  // only the last character is different
    }
    check("random strings", random, words);
    Texts border(tira::checked ? 200 : 5000, "ab");  // the word is only there over the borders
    check("borders", border, {"ba", "abab", "ab"});
}

// ------------------------------------------------------------------- Task 8

TEST_CASE("task8: the full query") {
    cuda::stream stream{tira::gpu()};
    const auto check = [&](const std::string& name, const Shop& shop, const std::vector<Query>& queries) {
        CAPTURE(name);
        const GpuShop on_gpu(stream, shop);
        for (const Query& query : queries) {
            CAPTURE(query.word);
            CAPTURE(query.day_low);
            CAPTURE(query.day_high);
            CAPTURE(query.discount_low);
            CAPTURE(query.discount_high);
            auto sums = tira::to_gpu(stream, std::vector<std::int64_t>(categories, -1));
            revenue(stream, on_gpu.sales(), on_gpu.products(), query, sums);
            CHECK((tira::to_host(stream, sums) == revenue(shop, query)));
        }
    };
    const std::vector<Query> queries{{365, 730, 2, 5, "lamp"},   {0, 2556, 0, 11, "e"},        {100, 101, 0, 11, "green"}, {2000, 9999, 5, 6, "wooden table"},
                                     {500, 500, 0, 11, "chair"}, {0, 2556, 0, 11, "elephant"}, {-10, 5, 10, 11, "no. 1"},  {0, 2556, 20, 30, "red"}};
    check("a small shop", make_shop(500, 20, 1), queries);
    check("no sales", make_shop(0, 20, 2), queries);
    check("only one product", make_shop(3000, 1, 3), {{0, 2556, 0, 11, " "}});
    Shop shop = tira::checked ? make_shop(20'000, 300, 4) : make_shop(1'000'003, 20'000, 4);
    check("a shop", shop, queries);
    // The same sales in the order of their prices. Now the days are not sorted, and other columns have differences.
    std::vector<std::uint32_t> order(shop.sales.day.size());
    std::iota(order.begin(), order.end(), 0u);
    std::ranges::sort(order, {}, [&](std::uint32_t i) { return shop.sales.price[i]; });
    HostSales& s = shop.sales;
    for (auto* column : {&s.day, &s.product, &s.quantity, &s.price, &s.discount}) {
        const Values old = *column;
        for (std::size_t i = 0; i < order.size(); ++i) (*column)[i] = old[order[i]];
    }
    check("sales in the order of their prices", shop, queries);
}
