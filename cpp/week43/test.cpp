// Tests for week 43. Run one task: ./w43_test --test-case="task1*"
#include <doctest/doctest.h>

#include <algorithm>
#include <cstdint>
#include <random>
#include <unordered_map>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w43;

namespace {

using Rng = std::mt19937_64;
using Keys = std::vector<std::uint32_t>;

Keys random_keys(std::size_t n, Rng& rng) {
    Keys keys(n);
    for (auto& k : keys) k = static_cast<std::uint32_t>(rng());
    return keys;
}

// Small sizes, sizes around the ones of a warp, of a block and of a tile, and two larger ones.
std::vector<std::size_t> sizes() {
    std::vector<std::size_t> s{1, 2, 31, 32, 33, 255, 256, 257, 1000, 4095, 4096, 4097, 8192, 20'000, 65'537, 100'003};
    if (!tira::checked) s.insert(s.end(), {std::size_t{1'000'000}, std::size_t{5'000'011}});
    return s;
}

// Keys that are difficult for a sort by digits: random ones, small ones, equal ones, sorted ones, and keys of which only
// one byte is different.
std::vector<Keys> many_kinds(std::size_t n, Rng& rng) {
    std::vector<Keys> kinds(6, random_keys(n, rng));
    for (auto& k : kinds[1]) k %= 100;
    std::ranges::fill(kinds[2], 0xffffffff);
    std::ranges::sort(kinds[3], std::greater{});
    for (auto& k : kinds[4]) k = (k & 0x0000ff00) | 0xab00cd12;
    for (auto& k : kinds[5]) k = k % 16 == 0 ? k : 0x01020304;  // most keys are equal
    return kinds;
}

Keys sorted_by_digit(Keys keys, int digit) {
    std::ranges::stable_sort(keys, {}, [&](std::uint32_t k) { return k >> 8 * digit & 255; });
    return keys;
}

// A random key that's allowed in a table.
std::uint32_t table_key(Rng& rng) { return static_cast<std::uint32_t>(rng() % 0xffffffff); }

using Map = std::unordered_map<std::uint32_t, std::uint32_t>;

void add_to(Map& map, const std::vector<Slot>& pairs) {
    for (const Slot pair : pairs) {
        const auto [it, fresh] = map.try_emplace(key_of(pair), value_of(pair));
        if (!fresh) it->second = std::min(it->second, value_of(pair));
    }
}

// Does the table have exactly the pairs of the map, and can a search find each of them?
void check_table(const std::vector<Slot>& table, const Map& map) {
    std::size_t pairs = 0, wrong = 0, lost = 0;
    for (std::size_t place = 0; place < table.size(); ++place) {
        const Slot slot = table[place];
        if (slot == empty) continue;
        ++pairs;
        const auto it = map.find(key_of(slot));
        wrong += it == map.end() || it->second != value_of(slot);
        const std::size_t buckets = table.size() / bucket_size;
        std::size_t walk = bucket_size * first_bucket(key_of(slot), buckets);
        while (walk != place && table[walk] != empty && key_of(table[walk]) != key_of(slot))
            walk = (walk + 1) % bucket_size != 0 ? walk + 1 : bucket_size * next_bucket(walk / bucket_size, key_of(slot), buckets);
        lost += walk != place;
    }
    CHECK(pairs == map.size());
    CHECK(wrong == 0);
    CHECK(lost == 0);
}

// Different keys whose paths all begin in the last bucket of a table.
std::vector<Slot> pairs_for_one_bucket(std::size_t n, std::size_t slots, Rng& rng) {
    std::vector<Slot> pairs;
    while (pairs.size() < n) {
        const std::uint32_t key = table_key(rng);
        if (first_bucket(key, slots / bucket_size) == slots / bucket_size - 1) pairs.push_back(make_slot(key, static_cast<std::uint32_t>(rng() % 1000)));
    }
    return pairs;
}

}  // namespace

TEST_CASE("task1 histograms") {
    cuda::stream stream{tira::gpu()};
    Rng rng(1);
    const auto check = [&](const Keys& keys) {
        Keys expected(1024);
        for (const std::uint32_t k : keys)
            for (int d = 0; d < 4; ++d) ++expected[static_cast<std::size_t>(256 * d) + (k >> 8 * d & 255)];
        auto counts = tira::to_gpu(stream, Keys(1024, 7));
        histograms(stream, tira::to_gpu(stream, keys), counts);
        CAPTURE(keys.size());
        CHECK((tira::to_host(stream, counts) == expected));
    };
    check({});
    for (const std::size_t n : sizes())
        for (const Keys& keys : many_kinds(n, rng)) check(keys);
}

TEST_CASE("task2 sort_by_digit") {
    cuda::stream stream{tira::gpu()};
    Rng rng(2);
    sort_by_digit(stream, {}, 0, {});
    for (const std::size_t n : sizes()) {
        int digit = 0;
        for (const Keys& keys : many_kinds(n, rng)) {
            CAPTURE(n);
            CAPTURE(digit);
            const auto in = tira::to_gpu(stream, keys);
            auto out = tira::to_gpu(stream, Keys(n, 7));
            sort_by_digit(stream, in, digit, out);
            CHECK((tira::to_host(stream, out) == sorted_by_digit(keys, digit)));
            CHECK((tira::to_host(stream, in) == keys));
            digit = (digit + 1) % 4;
        }
    }
}

TEST_CASE("task3 sort_tiles") {
    cuda::stream stream{tira::gpu()};
    Rng rng(3);
    sort_tiles(stream, {}, 0, {});
    for (const std::size_t n : sizes()) {
        int digit = 0;
        for (const Keys& keys : many_kinds(n, rng)) {
            CAPTURE(n);
            CAPTURE(digit);
            Keys expected;
            for (std::size_t first = 0; first < n; first += tile_size) {
                const auto begin = keys.begin() + static_cast<std::ptrdiff_t>(first);
                const Keys tile = sorted_by_digit(Keys(begin, begin + static_cast<std::ptrdiff_t>(std::min<std::size_t>(tile_size, n - first))), digit);
                expected.insert(expected.end(), tile.begin(), tile.end());
            }
            auto out = tira::to_gpu(stream, Keys(n, 7));
            sort_tiles(stream, tira::to_gpu(stream, keys), digit, out);
            CHECK((tira::to_host(stream, out) == expected));
            digit = (digit + 1) % 4;
        }
    }
}

TEST_CASE("task4 radix_sort") {
    cuda::stream stream{tira::gpu()};
    Rng rng(4);
    radix_sort(stream, {}, {});
    for (const std::size_t n : sizes()) {
        for (Keys& keys : many_kinds(n, rng)) {
            CAPTURE(n);
            auto gpu_keys = tira::to_gpu(stream, keys), other = tira::to_gpu(stream, Keys(n, 7));
            radix_sort(stream, gpu_keys, other);
            std::ranges::sort(keys);
            CHECK((tira::to_host(stream, gpu_keys) == keys));
        }
    }
    // Many runs: the blocks can come in a different order each time.
    const Keys keys = random_keys(tira::checked ? 50'000 : 1'000'000, rng);
    Keys expected = keys;
    std::ranges::sort(expected);
    int wrong = 0;
    for (int round = 0; round < (tira::checked ? 3 : 30); ++round) {
        auto gpu_keys = tira::to_gpu(stream, keys), other = tira::gpu_buffer<std::uint32_t>(stream, keys.size());
        radix_sort(stream, gpu_keys, other);
        wrong += tira::to_host(stream, gpu_keys) != expected;
    }
    CHECK(wrong == 0);
}

TEST_CASE("task5 merge") {
    cuda::stream stream{tira::gpu()};
    Rng rng(5);
    // The values are different for all items, so the test sees each wrong order of items with the same key.
    const auto check = [&](std::size_t a_size, std::size_t b_size, std::uint32_t a_first, std::uint32_t b_first, std::uint32_t range) {
        CAPTURE(a_size);
        CAPTURE(b_size);
        CAPTURE(range);
        std::vector<Item> a(a_size), b(b_size), expected(a_size + b_size);
        for (auto& x : a) x.key = a_first + static_cast<std::uint32_t>(rng() % range);
        for (auto& x : b) x.key = b_first + static_cast<std::uint32_t>(rng() % range);
        std::ranges::sort(a, {}, &Item::key);
        std::ranges::sort(b, {}, &Item::key);
        std::uint32_t number = 0;
        for (auto& x : a) x.value = number++;
        for (auto& x : b) x.value = number++;
        std::ranges::merge(a, b, expected.begin(), {}, &Item::key, &Item::key);
        auto out = tira::to_gpu(stream, std::vector<Item>(expected.size(), Item{7, 7}));
        merge(stream, tira::to_gpu(stream, a), tira::to_gpu(stream, b), out);
        CHECK((tira::to_host(stream, out) == expected));
    };
    check(0, 0, 0, 0, 10);
    for (const std::size_t n : sizes()) {
        check(n, 0, 0, 0, 1000);
        check(0, n, 0, 0, 1000);
        check(n, n, 0, 0, 0xffffffff);
        check(n, 1 + rng() % n, 0, 0, 10);         // many equal keys
        check(1 + rng() % n, n, 0, 0, 1);          // only equal keys
        check(n, n / 3 + 1, 5'000, 0, 5'000);      // all of b comes before a
        check(n / 3 + 1, n, 0, 5'000, 5'000);      // all of a comes before b
    }
}

TEST_CASE("task6 insert") {
    cuda::stream stream{tira::gpu()};
    Rng rng(6);
    const auto check = [&](std::size_t slots, const std::vector<std::vector<Slot>>& calls) {
        CAPTURE(slots);
        auto table = tira::to_gpu(stream, std::vector<Slot>(slots, empty));
        Map map;
        for (const auto& pairs : calls) {
            insert(stream, tira::to_gpu(stream, pairs), table);
            add_to(map, pairs);
            check_table(tira::to_host(stream, table), map);
        }
    };
    const auto random_pairs = [&](std::size_t n, std::uint32_t keys) {
        std::vector<Slot> pairs(n);
        for (auto& p : pairs) {
            const std::uint32_t k = keys == 0 ? table_key(rng) : static_cast<std::uint32_t>(rng() % keys);
            const std::uint32_t v = static_cast<std::uint32_t>(rng());
            p = make_slot(k, v);
        }
        return pairs;
    };
    check(4, {{}, {make_slot(7, 7)}, {make_slot(7, 5), make_slot(8, 5)}, {make_slot(7, 6), make_slot(0, 0)}});
    check(64, {random_pairs(20, 0), random_pairs(20, 0), random_pairs(20, 0)});
    check(64, {random_pairs(10'000, 50)});                              // the same few keys again and again
    check(64, {random_pairs(10'000, 1)});                               // only one key
    check(1024, {pairs_for_one_bucket(200, 1024, rng), pairs_for_one_bucket(200, 1024, rng)});
    check(std::size_t{1} << 16, {random_pairs(30'000, 0), random_pairs(30'000, 0)});
    if (!tira::checked) check(std::size_t{1} << 21, {random_pairs(1'000'000, 0), random_pairs(900'000, 0), random_pairs(2'000'000, 100'000)});
}

TEST_CASE("task7 find") {
    cuda::stream stream{tira::gpu()};
    Rng rng(7);
    const auto check = [&](std::size_t slots, const std::vector<Slot>& pairs) {
        CAPTURE(slots);
        CAPTURE(pairs.size());
        std::vector<Slot> table(slots, empty);
        baseline::insert(pairs, table);
        Map map;
        add_to(map, pairs);
        // Half of the keys are in the table, and most of the others aren't.
        Keys keys;
        for (const Slot pair : pairs) keys.push_back(key_of(pair)), keys.push_back(table_key(rng));
        keys.push_back(0);
        std::ranges::shuffle(keys, rng);
        Keys expected;
        for (const std::uint32_t k : keys) expected.push_back(map.contains(k) ? map.at(k) : not_found);
        auto values = tira::to_gpu(stream, Keys(keys.size(), 7));
        find(stream, tira::to_gpu(stream, table), tira::to_gpu(stream, keys), values);
        CHECK((tira::to_host(stream, values) == expected));
    };
    const auto random_pairs = [&](std::size_t n) {
        std::vector<Slot> pairs(n);
        for (auto& p : pairs) {
            const std::uint32_t k = table_key(rng);
            const std::uint32_t v = static_cast<std::uint32_t>(rng() % 1'000'000);
            p = make_slot(k, v);
        }
        return pairs;
    };
    find(stream, tira::to_gpu(stream, std::vector<Slot>(4, empty)), {}, {});
    check(4, {});
    check(4, random_pairs(3));
    check(64, random_pairs(63));  // only one empty slot
    check(1024, pairs_for_one_bucket(500, 1024, rng));
    check(std::size_t{1} << 16, random_pairs(20'000));
    check(std::size_t{1} << 16, random_pairs(60'000));
    if (!tira::checked) check(std::size_t{1} << 21, random_pairs(1'900'000));
}

TEST_CASE("task8 count_groups") {
    cuda::stream stream{tira::gpu()};
    Rng rng(8);
    const auto check = [&](const Keys& keys, std::size_t more_room) {
        CAPTURE(keys.size());
        Keys sorted = keys;
        std::ranges::sort(sorted);
        std::vector<Slot> expected;
        for (const std::uint32_t k : sorted) {
            if (expected.empty() || key_of(expected.back()) != k) expected.push_back(make_slot(k, 0));
            ++expected.back();
        }
        CAPTURE(expected.size());
        auto groups = tira::to_gpu(stream, std::vector<Slot>(expected.size() + more_room, 7));
        REQUIRE(count_groups(stream, tira::to_gpu(stream, keys), groups) == expected.size());
        auto got = tira::to_host(stream, groups);
        got.resize(expected.size());
        CHECK((got == expected));
    };
    check({}, 3);
    check({5}, 0);
    check({5, 3, 5, 0, 3, 5}, 2);
    for (const std::size_t n : sizes()) {
        Keys keys(n);
        for (auto& k : keys) k = table_key(rng);  // almost all keys are different
        check(keys, 10);
        for (auto& k : keys) k %= 1000;  // few groups
        check(keys, 0);
        for (auto& k : keys) {  // some groups are much larger than others
            const std::uint64_t a = 1 + rng() % 20'000;
            const std::uint64_t b = 1 + rng() % a;
            k = static_cast<std::uint32_t>(rng() % b) << 12;
        }
        check(keys, 5);
        check(Keys(n, 42), 1);  // one group
    }
}
