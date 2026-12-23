// The tests of week 5. To run the tests of one task: ./w05_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <map>
#include <set>
#include <tuple>
#include <utility>

using namespace w05;

TEST_CASE("task1: short lists") {
    CHECK(fairest_choice({40, 12, 25, 31, 14, 28}, 3) == 6);
    CHECK(fairest_choice({40, 12, 25, 31, 14, 28}, 2) == 2);
    CHECK(fairest_choice({40, 12, 25, 31, 14, 28}, 6) == 28);
    CHECK(fairest_choice({40, 12, 25}, 1) == 0);
    CHECK(fairest_choice({5, 5, 9}, 2) == 0);
    CHECK(fairest_choice({7}, 1) == 0);
}

TEST_CASE("task1: random lists") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 30), k = random.number(1, n);
        auto prices = random.numbers(n, 1, 30);
        // All ways to choose k presents.
        int want = 1000;
        for (int choice = 0; choice < (1 << n); choice++) {
            int count = 0, low = 1000, high = 0;
            for (int i = 0; i < n; i++) {
                if (choice >> i & 1) {
                    count++;
                    low = std::min(low, prices[i]);
                    high = std::max(high, prices[i]);
                }
            }
            if (count == k) want = std::min(want, high - low);
        }
        CAPTURE(prices);
        CAPTURE(k);
        REQUIRE(fairest_choice(prices, k) == want);
    }
}

TEST_CASE("task1: a long list") {
    tira::large_input("1,000,000 prices, k = 500,000");
    std::vector<int> prices(1'000'000);
    for (int i = 0; i < 1'000'000; i++) prices[i] = i < 600'000 ? 2 * i : 1'200'000 + 3 * (i - 600'000);
    tira::Random(11).shuffle(prices);
    CHECK(fairest_choice(prices, 500'000) == 2 * 499'999);
}

TEST_CASE("task2: small tables") {
    using Names = std::vector<std::string>;
    CHECK(medal_table({{"Finland", 1, 4, 2}, {"Norway", 1, 4, 3}, {"Sweden", 2, 0, 1}, {"Chile", 1, 4, 2}}) ==
          Names{"Sweden", "Norway", "Chile", "Finland"});
    CHECK(medal_table({{"Peru", 0, 0, 1}, {"Kenya", 0, 1, 0}, {"Japan", 1, 0, 0}}) == Names{"Japan", "Kenya", "Peru"});
    CHECK(medal_table({{"b", 0, 0, 0}, {"c", 0, 0, 0}, {"a", 0, 0, 0}}) == Names{"a", "b", "c"});
    CHECK(medal_table({{"Finland", 0, 0, 9}, {"Norway", 0, 1, 0}}) == Names{"Norway", "Finland"});
    CHECK(medal_table({}) == Names{});
}

TEST_CASE("task2: random tables") {
    tira::Random random(2);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 20);
        std::vector<Country> countries;
        // The same rule in another form: the best country is the one with the smallest key.
        std::set<std::tuple<int, int, int, std::string>> keys;
        std::vector<std::string> input;
        for (int i : random.permutation(n)) {
            Country c = {std::string(1, static_cast<char>('a' + i % 26)) + std::to_string(i), static_cast<int>(random.number(0, 2)),
                         static_cast<int>(random.number(0, 2)), static_cast<int>(random.number(0, 2))};
            countries.push_back(c);
            keys.insert({-c.gold, -c.silver, -c.bronze, c.name});
            input.push_back(std::format("{} {} {} {}", c.name, c.gold, c.silver, c.bronze));
        }
        std::vector<std::string> want;
        for (const auto& key : keys) want.push_back(std::get<3>(key));
        CAPTURE(input);
        REQUIRE(medal_table(countries) == want);
    }
}

TEST_CASE("task2: a large table") {
    tira::large_input("200,000 countries");
    std::vector<Country> countries;
    for (int i : tira::Random(22).permutation(200'000)) countries.push_back({"land" + std::to_string(1'000'000 + i), i / 1000, 5, i % 1000 / 100});
    auto names = medal_table(countries);
    REQUIRE(names.size() == 200'000);
    CHECK(names[0] == "land1199900");  // 199 gold medals and 9 bronze medals
    CHECK(names[99] == "land1199999");
    CHECK(names[100] == "land1199800");
    CHECK(names[199'999] == "land1000099");
}

TEST_CASE("task3: small groups") {
    CHECK(rent_skis({180, 165, 195, 170}, {172, 190, 160, 150}, 5) == 3);
    CHECK(rent_skis({180, 165, 195, 170}, {172, 190, 160, 150}, 0) == 0);
    CHECK(rent_skis({180, 165, 195, 170}, {172, 190, 160, 150}, 50) == 4);
    CHECK(rent_skis({170, 170, 170}, {170}, 10) == 1);
    CHECK(rent_skis({170, 180}, {175, 165}, 5) == 2);
    CHECK(rent_skis({}, {170}, 5) == 0);
    CHECK(rent_skis({170}, {}, 5) == 0);
}

// Tries for each person all pairs of skis that are left.
static int best_rent(const std::vector<int>& wishes, const std::vector<int>& skis, int d, std::size_t person, int used) {
    if (person == wishes.size()) return 0;
    int best = best_rent(wishes, skis, d, person + 1, used);
    for (std::size_t j = 0; j < skis.size(); j++) {
        if (!(used >> j & 1) && std::abs(skis[j] - wishes[person]) <= d) {
            best = std::max(best, 1 + best_rent(wishes, skis, d, person + 1, used | 1 << j));
        }
    }
    return best;
}

TEST_CASE("task3: random groups") {
    tira::Random random(3);
    for (int round = 0; round < 300; round++) {
        auto wishes = random.numbers(random.number(1, 2 + round / 75), 1, 12);
        auto skis = random.numbers(random.number(1, 2 + round / 75), 1, 12);
        int d = random.number(0, 3);
        CAPTURE(wishes);
        CAPTURE(skis);
        CAPTURE(d);
        REQUIRE(rent_skis(wishes, skis, d) == best_rent(wishes, skis, d, 0, 0));
    }
}

TEST_CASE("task3: a large group") {
    tira::large_input("1,000,000 people and 1,000,000 pairs of skis");
    std::vector<int> wishes(1'000'000), skis(1'000'000);
    for (int i = 0; i < 1'000'000; i++) {
        wishes[i] = 10 * i;
        skis[i] = 10 * i + (i % 2 == 0 ? 3 : 5);
    }
    tira::Random random(33);
    random.shuffle(wishes);
    random.shuffle(skis);
    CHECK(rent_skis(wishes, skis, 3) == 500'000);
}

TEST_CASE("task4: a few lamps") {
    CHECK(lit_length({{3, 2}, {6, 2}, {15, 1}}) == 9);
    CHECK(lit_length({{0, 5}}) == 10);
    CHECK(lit_length({{0, 5}, {0, 5}}) == 10);
    CHECK(lit_length({{0, 10}, {3, 2}}) == 20);  // the second lamp is inside the first one
    CHECK(lit_length({{0, 1}, {2, 1}}) == 4);    // the two parts meet at 1
    CHECK(lit_length({{-7, 0}}) == 0);
    CHECK(lit_length({}) == 0);
}

TEST_CASE("task4: random lamps") {
    tira::Random random(4);
    for (int round = 0; round < 300; round++) {
        std::vector<Lamp> lamps;
        std::vector<std::pair<int, int>> as_pairs;
        std::set<int> lit;  // the metres that are lit
        for (int i = random.number(1, 2 + round / 40); i > 0; i--) {
            int position = random.number(-20, 20), reach = random.number(0, 5);
            lamps.push_back({position, reach});
            as_pairs.push_back({position, reach});
            for (int x = position - reach; x < position + reach; x++) lit.insert(x);
        }
        CAPTURE(as_pairs);
        REQUIRE(lit_length(lamps) == lit.size());
    }
}

TEST_CASE("task4: a long road") {
    CHECK(lit_length({{1'000'000'000, 1'000'000'000}, {-1'000'000'000, 1'000'000'000}}) == 4'000'000'000);
    tira::large_input("1,000,000 lamps");
    std::vector<Lamp> lamps(1'000'000);
    for (int i = 0; i < 1'000'000; i++) lamps[i] = {i * 1000, i % 2 == 0 ? 700 : 400};
    tira::Random(44).shuffle(lamps);
    // The gap between two lamps is 1000, and 700 + 400 is more than this, so only the ends stick out.
    CHECK(lit_length(lamps) == 999'999'000 + 700 + 400);
}

TEST_CASE("task5: a few films") {
    CHECK(count_disagreements({2, 0, 1, 3}, {0, 2, 3, 1}) == 2);
    CHECK(count_disagreements({0, 1, 2}, {0, 1, 2}) == 0);
    CHECK(count_disagreements({0, 1, 2}, {2, 1, 0}) == 3);
    CHECK(count_disagreements({1, 0}, {0, 1}) == 1);
    CHECK(count_disagreements({0}, {0}) == 0);
    CHECK(count_disagreements({}, {}) == 0);
}

TEST_CASE("task5: random rankings") {
    tira::Random random(5);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 20);
        auto a = random.permutation(n), b = random.permutation(n);
        std::vector<int> in_a(n), in_b(n);
        for (int i = 0; i < n; i++) in_a[a[i]] = in_b[b[i]] = i;
        long long want = 0;
        for (int x = 0; x < n; x++) {
            for (int y = 0; y < x; y++) want += (in_a[x] < in_a[y]) != (in_b[x] < in_b[y]);
        }
        CAPTURE(a);
        CAPTURE(b);
        REQUIRE(count_disagreements(a, b) == want);
    }
}

TEST_CASE("task5: many films") {
    tira::large_input("1,000,000 films, and the second friend has the opposite taste");
    auto a = tira::Random(55).permutation(1'000'000);
    auto b = a;
    std::ranges::reverse(b);
    CHECK(count_disagreements(a, b) == 1'000'000LL * 999'999 / 2);
}

// A box with n nuts, where nut i fits bolt bolts[i].
static Box make_box(const std::vector<int>& bolts, tira::Random& random) {
    int n = bolts.size();
    std::vector<int> nut_sizes = random.permutation(n), bolt_sizes(n);
    for (int i = 0; i < n; i++) bolt_sizes[bolts[i]] = nut_sizes[i];
    return Box(nut_sizes, bolt_sizes);
}

TEST_CASE("task6: small boxes") {
    tira::Random random(6);
    for (int round = 0; round < 300; round++) {
        auto bolts = random.permutation(random.number(1, 2 + round / 10));
        Box box = make_box(bolts, random);
        CAPTURE(bolts);
        REQUIRE(match(box) == bolts);
    }
    Box empty({}, {});
    CHECK(match(empty) == std::vector<int>{});
}

TEST_CASE("task6: at most 10,000,000 attempts for 100,000 nuts") {
    tira::large_input("a box with 100,000 nuts and bolts");
    tira::Random random(66);
    auto bolts = random.permutation(100'000);
    Box box = make_box(bolts, random);
    CHECK(match(box) == bolts);
    CHECK(box.attempts() <= 10'000'000);

    // Nuts and bolts that are already in the right order.
    std::vector<int> sizes(100'000);
    for (int i = 0; i < 100'000; i++) sizes[i] = i;
    Box sorted_box(sizes, sizes);
    CHECK(match(sorted_box) == sizes);
    CHECK(sorted_box.attempts() <= 10'000'000);
}

TEST_CASE("task7: a few requests") {
    CHECK(count_requests({50, 20, 70, 20, 90}, {{20, 50}, {51, 69}, {70, 100}}) == std::vector{3, 0, 2});
    CHECK(count_requests({50, 20, 70, 20, 90}, {{20, 20}, {0, 19}, {0, 1000}, {91, 95}}) == std::vector{2, 0, 5, 0});
    CHECK(count_requests({}, {{1, 5}}) == std::vector{0});
    CHECK(count_requests({7}, {}) == std::vector<int>{});
}

TEST_CASE("task7: random requests") {
    tira::Random random(7);
    for (int round = 0; round < 300; round++) {
        auto times = random.numbers(random.number(1, 2 + round / 20), 0, 20);
        std::vector<Question> questions;
        std::vector<std::pair<int, int>> as_pairs;
        std::vector<int> want;
        for (int i = random.number(1, 5); i > 0; i--) {
            int from = random.number(0, 20), to = random.number(from, 22);
            questions.push_back({from, to});
            as_pairs.push_back({from, to});
            want.push_back(std::ranges::count_if(times, [&](int t) { return from <= t && t <= to; }));
        }
        CAPTURE(times);
        CAPTURE(as_pairs);
        REQUIRE(count_requests(times, questions) == want);
    }
}

TEST_CASE("task7: a busy server") {
    tira::large_input("1,000,000 requests and 1,000,000 questions");
    std::vector<int> times(1'000'000);
    for (int i = 0; i < 1'000'000; i++) times[i] = 1'700'000'000 + 2 * i;
    tira::Random(77).shuffle(times);
    std::vector<Question> questions(1'000'000);
    for (int i = 0; i < 1'000'000; i++) questions[i] = {1'700'000'000 + i, 1'700'000'000 + 2 * i};
    auto result = count_requests(times, questions);
    REQUIRE(result.size() == 1'000'000);
    bool right = true;
    for (int i = 0; i < 1'000'000; i++) right = right && result[i] == i - (i + 1) / 2 + 1;
    CHECK(right);
}

TEST_CASE("task8: short books") {
    CHECK(pages_per_day({10, 25, 15, 30, 20}, 3) == 45);
    CHECK(pages_per_day({10, 25, 15, 30, 20}, 1) == 100);
    CHECK(pages_per_day({10, 25, 15, 30, 20}, 5) == 30);
    CHECK(pages_per_day({10, 25, 15, 30, 20}, 9) == 30);
    CHECK(pages_per_day({7}, 1) == 7);
    CHECK(pages_per_day({1, 1, 1, 1}, 2) == 2);
}

TEST_CASE("task8: random books") {
    tira::Random random(8);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 30), days = random.number(1, 6);
        auto chapters = random.numbers(n, 1, 30);
        // Each bit of `ends` says whether a day ends after this chapter.
        int want = 1'000'000;
        for (int ends = 0; ends < (1 << (n - 1)); ends++) {
            int used = 1, today = 0, longest = 0;
            for (int i = 0; i < n; i++) {
                today += chapters[i];
                longest = std::max(longest, today);
                if (ends >> i & 1) {
                    used++;
                    today = 0;
                }
            }
            if (used <= days) want = std::min(want, longest);
        }
        CAPTURE(chapters);
        CAPTURE(days);
        REQUIRE(pages_per_day(chapters, days) == want);
    }
}

TEST_CASE("task8: a very long book") {
    tira::large_input("a book of 1,000,000 chapters");
    std::vector<int> chapters(1'000'000, 1'000'000'000);
    CHECK(pages_per_day(chapters, 1) == 1'000'000'000'000'000);
    CHECK(pages_per_day(chapters, 3) == 333'334'000'000'000);
    CHECK(pages_per_day(chapters, 1000) == 1'000'000'000'000);
}
