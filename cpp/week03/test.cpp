// The tests of week 3. To run the tests of one task: ./w03_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "ideas.hpp"
#include "tasks.hpp"
#include "testing.hpp"

using namespace w03;

TEST_CASE("task1: short lists") {
    CHECK(best_profit({3, 7, 5, 1, 4, 6, 2, 3}, 1) == 5);
    CHECK(best_profit({3, 7, 5, 1, 4, 6, 2, 3}, 2) == 5);
    CHECK(best_profit({3, 7, 5, 1, 4, 6, 2, 3}, 3) == 3);
    CHECK(best_profit({3, 7, 5, 1, 4, 6, 2, 3}, 7) == 0);
    CHECK(best_profit({1, 9}, 2) == 0);
    CHECK(best_profit({1, 9}, 1) == 8);
    CHECK(best_profit({5}, 1) == 0);
    CHECK(best_profit({}, 1) == 0);
}

TEST_CASE("task1: random lists") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 20), k = random.number(1, 1 + round / 50);
        auto prices = random.numbers(n, 1, 10);
        int want = 0;
        for (int i = 0; i < n; i++) {
            for (int j = i + k; j < n; j++) want = std::max(want, prices[j] - prices[i]);
        }
        CAPTURE(prices);
        CAPTURE(k);
        REQUIRE(best_profit(prices, k) == want);
    }
}

TEST_CASE("task1: a long list") {
    tira::large_input("1,000,000 prices, k = 500,000");
    std::vector<int> prices(1'000'000);
    for (int i = 0; i < 1'000'000; i++) prices[i] = i < 500'000 ? 1'000'000 - i : i;
    CHECK(best_profit(prices, 500'000) == 499'998);
}

TEST_CASE("task2: short lists") {
    CHECK(best_two_trades({3, 7, 5, 1, 4, 6, 2, 3}) == 9);
    CHECK(best_two_trades({1, 2, 3, 4, 5}) == 4);
    CHECK(best_two_trades({5, 4, 3}) == 0);
    CHECK(best_two_trades({1, 5, 1, 5, 1, 5}) == 8);
    CHECK(best_two_trades({7}) == 0);
    CHECK(best_two_trades({}) == 0);
}

TEST_CASE("task2: random lists") {
    tira::Random random(2);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 25);
        auto prices = random.numbers(n, 1, 10);
        int want = 0;
        for (int a = 0; a < n; a++) {
            for (int b = a; b < n; b++) {
                for (int c = b; c < n; c++) {
                    for (int d = c; d < n; d++) want = std::max(want, prices[b] - prices[a] + prices[d] - prices[c]);
                }
            }
        }
        CAPTURE(prices);
        REQUIRE(best_two_trades(prices) == want);
    }
}

TEST_CASE("task2: a long list") {
    tira::large_input("1,000,000 prices");
    std::vector<int> prices(1'000'000);
    // From 0 up to 400,000, down to 100,000, and up again to 399,999.
    for (int i = 0; i < 1'000'000; i++) prices[i] = i < 400'000 ? i : i < 700'000 ? 800'000 - i : i - 600'000;
    CHECK(best_two_trades(prices) == 400'000 + 299'999);
}

static void check_list(const std::vector<int>& numbers, std::size_t at_least) {
    CAPTURE(numbers);
    REQUIRE_MESSAGE(numbers.size() >= at_least, "the list is too short");
    REQUIRE_MESSAGE(numbers.size() <= 6, "the list can have at most 6 numbers");
    for (int x : numbers) REQUIRE_MESSAGE((-10 <= x && x <= 10), "the numbers have to be from -10 to 10");
}

TEST_CASE("task3: problem 1") {
    auto prices = counterexample_1();
    check_list(prices, 1);
    INFO("your list: ", prices, ", the right answer: ", slow_1(prices));
    CHECK(fast_1(prices) != slow_1(prices));
}

TEST_CASE("task3: problem 2") {
    auto numbers = counterexample_2();
    check_list(numbers, 2);
    INFO("your list: ", numbers, ", the right answer: ", slow_2(numbers));
    CHECK(fast_2(numbers) != slow_2(numbers));
}

TEST_CASE("task3: problem 3") {
    auto numbers = counterexample_3();
    check_list(numbers, 1);
    INFO("your list: ", numbers, ", the right answer: ", slow_3(numbers));
    CHECK(fast_3(numbers) != slow_3(numbers));
}

TEST_CASE("task4: short texts") {
    CHECK(count_cats("cat") == 1);
    CHECK(count_cats("coat") == 1);
    CHECK(count_cats("ccaat") == 4);
    CHECK(count_cats("tac") == 0);
    CHECK(count_cats("catcat") == 4);
    CHECK(count_cats("dog") == 0);
    CHECK(count_cats("") == 0);
}

TEST_CASE("task4: random texts") {
    tira::Random random(4);
    for (int round = 0; round < 300; round++) {
        std::string text = random.text(random.number(0, 2 + round / 15), round % 2 == 0 ? "cat" : "catdog");
        int n = text.size();
        long long want = 0;
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) {
                for (int k = j + 1; k < n; k++) want += text[i] == 'c' && text[j] == 'a' && text[k] == 't';
            }
        }
        CAPTURE(text);
        REQUIRE(count_cats(text) == want);
    }
}

TEST_CASE("task4: a long text") {
    tira::large_input("a text of 999,999 characters");
    std::string text = std::string(333'333, 'c') + std::string(333'333, 'a') + std::string(333'333, 't');
    CHECK(count_cats(text) == 333'333LL * 333'333 * 333'333);
}

TEST_CASE("task5: short rows") {
    CHECK(fair_split({4, 2, 7, 3}) == 4);
    CHECK(fair_split({1, 1}) == 0);
    CHECK(fair_split({5}) == 5);
    CHECK(fair_split({1, 2, 3, 4, 10}) == 0);
    CHECK(fair_split({9, 1, 1}) == 7);
    CHECK(fair_split({}) == 0);
}

TEST_CASE("task5: random rows") {
    tira::Random random(5);
    for (int round = 0; round < 300; round++) {
        auto weights = random.numbers(random.number(1, 2 + round / 20), 1, 20);
        long long want = 1'000'000;
        for (std::size_t first = 0; first <= weights.size(); first++) {
            long long left = 0, right = 0;
            for (std::size_t i = 0; i < weights.size(); i++) (i < first ? left : right) += weights[i];
            want = std::min(want, std::abs(left - right));
        }
        CAPTURE(weights);
        REQUIRE(fair_split(weights) == want);
    }
}

TEST_CASE("task5: a long row") {
    tira::large_input("1,000,000 boxes");
    std::vector<int> weights(1'000'000, 1'000'000);
    weights[0] = 1;
    CHECK(fair_split(weights) == 999'999);
}

TEST_CASE("task6: a few days") {
    CHECK(rainy_days({0, 5, 7, 0, 5, 2}, 5, {{0, 5}, {1, 2}, {3, 3}, {4, 4}, {0, 0}}) == std::vector{3, 2, 0, 1, 0});
    CHECK(rainy_days({3}, 1, {{0, 0}}) == std::vector{1});
    CHECK(rainy_days({3, 1, 2}, 0, {{0, 2}}) == std::vector{3});
    CHECK(rainy_days({3, 1, 2}, 2, {}) == std::vector<int>{});
}

TEST_CASE("task6: random days") {
    tira::Random random(6);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 20), limit = random.number(0, 10);
        auto rain = random.numbers(n, 0, 10);
        std::vector<Period> periods;
        std::vector<std::pair<int, int>> as_pairs;
        std::vector<int> want;
        for (int i = random.number(1, 5); i > 0; i--) {
            int first = random.number(0, n - 1), last = random.number(first, n - 1);
            periods.push_back({first, last});
            as_pairs.push_back({first, last});
            want.push_back(std::count_if(rain.begin() + first, rain.begin() + last + 1, [&](int x) { return x >= limit; }));
        }
        CAPTURE(rain);
        CAPTURE(limit);
        CAPTURE(as_pairs);
        REQUIRE(rainy_days(rain, limit, periods) == want);
    }
}

TEST_CASE("task6: many days and many periods") {
    tira::large_input("1,000,000 days and 1,000,000 periods");
    std::vector<int> rain(1'000'000);
    for (int i = 0; i < 1'000'000; i++) rain[i] = i % 2;
    std::vector<Period> periods(1'000'000);
    for (int i = 0; i < 1'000'000; i++) periods[i] = {i / 2, 999'999 - i / 2};
    auto result = rainy_days(rain, 1, periods);
    REQUIRE(result.size() == 1'000'000);
    CHECK(result[0] == 500'000);
    CHECK(result[999'998] == 1);
    bool right = true;
    for (int i = 0; i < 1'000'000; i++) right = right && result[i] == 500'000 - i / 2;
    CHECK(right);
}

TEST_CASE("task7: short diaries") {
    CHECK(longest_streak("xx.x..xxx", 0) == 3);
    CHECK(longest_streak("xx.x..xxx", 1) == 4);
    CHECK(longest_streak("xx.x..xxx", 2) == 6);
    CHECK(longest_streak("xx.x..xxx", 3) == 9);
    CHECK(longest_streak("...", 2) == 2);
    CHECK(longest_streak("...", 0) == 0);
    CHECK(longest_streak("xxx", 5) == 3);
    CHECK(longest_streak("", 1) == 0);
}

TEST_CASE("task7: random diaries") {
    tira::Random random(7);
    for (int round = 0; round < 300; round++) {
        std::string days = random.text(random.number(0, 2 + round / 15), round % 2 == 0 ? "x." : "xxx.");
        int k = random.number(0, 1 + round / 60), n = days.size(), want = 0;
        for (int i = 0; i < n; i++) {
            for (int j = i; j < n; j++) {
                if (std::count(days.begin() + i, days.begin() + j + 1, '.') <= k) want = std::max(want, j - i + 1);
            }
        }
        CAPTURE(days);
        CAPTURE(k);
        REQUIRE(longest_streak(days, k) == want);
    }
}

TEST_CASE("task7: a long diary") {
    tira::large_input("a diary of 1,000,000 days, k = 250,000");
    std::string days(1'000'000, 'x');
    for (int i = 0; i < 1'000'000; i += 2) days[i] = '.';
    CHECK(longest_streak(days, 250'000) == 500'001);
}

TEST_CASE("task8: short lists") {
    CHECK(count_with_max({1, 3, 2, 3, 5, 3}, 3) == 9);
    CHECK(count_with_max({3}, 3) == 1);
    CHECK(count_with_max({4}, 3) == 0);
    CHECK(count_with_max({2, 2, 2}, 2) == 6);
    CHECK(count_with_max({1, 2, 3}, 3) == 3);
    CHECK(count_with_max({}, 1) == 0);
}

TEST_CASE("task8: random lists") {
    tira::Random random(8);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 20), x = random.number(1, 5);
        auto numbers = random.numbers(n, 1, 5);
        long long want = 0;
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j <= n; j++) want += *std::max_element(numbers.begin() + i, numbers.begin() + j) == x;
        }
        CAPTURE(numbers);
        CAPTURE(x);
        REQUIRE(count_with_max(numbers, x) == want);
    }
}

TEST_CASE("task8: a long list") {
    tira::large_input("1,000,000 numbers");
    std::vector<int> numbers(1'000'000, 1);
    numbers[500'000] = 2;
    CHECK(count_with_max(numbers, 2) == 500'001LL * 500'000);
    CHECK(count_with_max(numbers, 1) == 500'000LL * 500'001 / 2 + 499'999LL * 500'000 / 2);
}
