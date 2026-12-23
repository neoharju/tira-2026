// The tests of week 1. To run the tests of one task: ./w01_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

using namespace w01;

TEST_CASE("task1: small lists") {
    CHECK(count_odd({1, 2, 3}) == 2);
    CHECK(count_odd({2, 4, 6}) == 0);
    CHECK(count_odd({5}) == 1);
    CHECK(count_odd({}) == 0);
}

TEST_CASE("task1: negative numbers") {
    CHECK(count_odd({-3}) == 1);
    CHECK(count_odd({-4, -3, 0, 3, 4}) == 2);
}

TEST_CASE("task1: random lists") {
    tira::Random random(1);
    for (int round = 0; round < 100; round++) {
        // First the odd numbers, then the even ones, and then all of them in a random order.
        int odd = random.number(0, round / 5), even = random.number(0, round / 5);
        std::vector<int> numbers;
        for (int i = 0; i < odd; i++) numbers.push_back(2 * random.number(-1000, 1000) + 1);
        for (int i = 0; i < even; i++) numbers.push_back(2 * random.number(-1000, 1000));
        random.shuffle(numbers);
        CAPTURE(numbers);
        REQUIRE(count_odd(numbers) == odd);
    }
}

TEST_CASE("task2: small lists") {
    CHECK(average({5}) == 5);
    CHECK(average({1, 2, 3}) == 2);
    CHECK(average({1, 2, 4}) == 2);
    CHECK(average({3, 0, 3, 3}) == 2);
}

TEST_CASE("task2: negative numbers") {
    CHECK(average({-5}) == -5);
    CHECK(average({-1, -2}) == -2);
    CHECK(average({-1, 0}) == -1);
    CHECK(average({-7, 3, 1}) == -1);
    CHECK(average({-4, -2}) == -3);
}

TEST_CASE("task2: large numbers") {
    CHECK(average({2'000'000'000, 2'000'000'000}) == 2'000'000'000);
    CHECK(average({-2'000'000'000, -2'000'000'000, -1'999'999'998}) == -2'000'000'000);
    CHECK(average(std::vector<int>(1'000'000, 1'234'567'890)) == 1'234'567'890);
}

TEST_CASE("task3: small texts") {
    CHECK(longest_streak("xx.xxx..x") == 3);
    CHECK(longest_streak("...") == 0);
    CHECK(longest_streak("") == 0);
    CHECK(longest_streak("x") == 1);
    CHECK(longest_streak("xxxx") == 4);
    CHECK(longest_streak("x.xx") == 2);
    CHECK(longest_streak("xx.x.") == 2);
}

TEST_CASE("task3: random texts") {
    tira::Random random(3);
    for (int round = 0; round < 200; round++) {
        std::string days = random.text(random.number(0, 1 + round / 4), round % 2 == 0 ? "x." : "xxxx.");
        // The simple way: the text has a streak of length k if it contains k times 'x' as a part.
        int want = 0;
        while (days.contains(std::string(want + 1, 'x'))) want++;
        CAPTURE(days);
        REQUIRE(longest_streak(days) == want);
    }
}

TEST_CASE("task3: a long text") {
    tira::large_input("a text of 1,000,000 characters");
    std::string days(1'000'000, 'x');
    days[600'000] = '.';
    CHECK(longest_streak(days) == 600'000);
}

TEST_CASE("task4: small numbers") {
    CHECK(add("2", "3") == "5");
    CHECK(add("0", "0") == "0");
    CHECK(add("99", "1") == "100");
    CHECK(add("1", "99") == "100");
    CHECK(add("123", "4567") == "4690");
    CHECK(add("5", "5") == "10");
}

TEST_CASE("task4: random numbers") {
    tira::Random random(4);
    for (int round = 0; round < 500; round++) {
        // The numbers get longer and longer, but they still fit into a long long.
        long long limit = 10;
        for (int digits = round / 30; digits > 0; digits--) limit *= 10;
        long long a = random.number(0, limit), b = random.number(0, round % 2 == 0 ? limit : 1000);
        REQUIRE(add(std::to_string(a), std::to_string(b)) == std::to_string(a + b));
    }
}

TEST_CASE("task4: a million digits") {
    tira::large_input("two numbers with 1,000,000 digits");
    CHECK(add(std::string(1'000'000, '9'), "1") == "1" + std::string(1'000'000, '0'));
    CHECK(add(std::string(1'000'000, '4'), std::string(1'000'000, '3')) == std::string(1'000'000, '7'));
}

TEST_CASE("task5: the first loop") {
    for (long long n = 0; n <= 100; n++) {
        long long count = 0;
        for (long long i = 0; i < n; i++) {
            for (long long j = i + 1; j < n; j++) count++;
        }
        CAPTURE(n);
        REQUIRE(rounds_a(n) == count);
    }
    tira::large_input("n = 1,000,000,000");
    CHECK(rounds_a(1'000'000'000) == 499'999'999'500'000'000);
}

TEST_CASE("task5: the second loop") {
    for (long long n = 0; n <= 100; n++) {
        long long count = 0;
        for (long long i = 0; i < n; i++) {
            for (long long j = 0; j < i; j += 2) count++;
        }
        CAPTURE(n);
        REQUIRE(rounds_b(n) == count);
    }
    tira::large_input("n = 1,000,000,000");
    CHECK(rounds_b(1'000'000'000) == 250'000'000'000'000'000);
}

TEST_CASE("task5: the third loop") {
    for (long long n = 0; n <= 5000; n++) {
        long long count = 0;
        for (long long i = 1; i <= n; i *= 2) count++;
        CAPTURE(n);
        REQUIRE(rounds_c(n) == count);
    }
    tira::large_input("n = 1,000,000,000");
    CHECK(rounds_c(1'000'000'000) == 30);
}

TEST_CASE("task6: short queues") {
    CHECK(visible({160, 155, 170, 170, 182}) == 3);
    CHECK(visible({180, 170, 160}) == 1);
    CHECK(visible({160, 170, 180}) == 3);
    CHECK(visible({175}) == 1);
    CHECK(visible({}) == 0);
}

TEST_CASE("task6: random queues") {
    tira::Random random(6);
    for (int round = 0; round < 200; round++) {
        auto heights = random.numbers(random.number(0, 1 + round / 5), 150, round % 2 == 0 ? 200 : 155);
        int want = 0;
        for (std::size_t i = 0; i < heights.size(); i++) {
            want += std::all_of(heights.begin(), heights.begin() + i, [&](int h) { return h < heights[i]; });
        }
        CAPTURE(heights);
        REQUIRE(visible(heights) == want);
    }
}

TEST_CASE("task6: a long queue") {
    tira::large_input("a queue of 1,000,000 people");
    std::vector<int> heights(1'000'000);
    for (int i = 0; i < 1'000'000; i++) heights[i] = 1 + i / 2;
    CHECK(visible(heights) == 500'000);
}

TEST_CASE("task7: short lists") {
    CHECK(range_so_far({3, 2, 6, 5, 8, 5}) == std::vector{0, 1, 4, 4, 6, 6});
    CHECK(range_so_far({4}) == std::vector{0});
    CHECK(range_so_far({}) == std::vector<int>{});
    CHECK(range_so_far({5, -5, 7}) == std::vector{0, 10, 12});
}

TEST_CASE("task7: random lists") {
    tira::Random random(7);
    for (int round = 0; round < 200; round++) {
        auto numbers = random.numbers(random.number(0, 1 + round / 5), -100, 100);
        std::vector<int> want;
        for (std::size_t i = 0; i < numbers.size(); i++) {
            auto [low, high] = std::minmax_element(numbers.begin(), numbers.begin() + i + 1);
            want.push_back(*high - *low);
        }
        CAPTURE(numbers);
        REQUIRE(range_so_far(numbers) == want);
    }
}

TEST_CASE("task7: a long list") {
    tira::large_input("a list of 1,000,000 numbers");
    std::vector<int> numbers(1'000'000);
    for (int i = 0; i < 1'000'000; i++) numbers[i] = i % 2 == 0 ? i : -i;
    auto result = range_so_far(numbers);
    REQUIRE(result.size() == 1'000'000);
    CHECK(result[0] == 0);
    CHECK(result[1] == 1);
    CHECK(result[999'999] == 1'999'997);
}

TEST_CASE("task8: small elections") {
    CHECK(majority({7}) == 7);
    CHECK(majority({1, 2, 1}) == 1);
    CHECK(majority({1, 2, 2}) == 2);
    CHECK(majority({3, 3, 1, 2, 3, 3, 1}) == 3);
    CHECK(majority({5, 5, 5, 1, 1}) == 5);
    CHECK(majority({1, 1, 5, 5, 5}) == 5);
}

TEST_CASE("task8: random elections") {
    tira::Random random(8);
    for (int round = 0; round < 500; round++) {
        int n = random.number(1, 1 + round / 8), winner = random.number(-1000, 1000);
        auto votes = random.numbers(n, round % 2 == 0 ? -1000 : winner - 2, round % 2 == 0 ? 1000 : winner + 2);
        for (int i = 0; i < n / 2 + 1; i++) votes[i] = winner;
        random.shuffle(votes);
        CAPTURE(votes);
        REQUIRE(majority(votes) == winner);
    }
}

TEST_CASE("task8: a large election, and the memory") {
    tira::large_input("1,000,001 votes");
    std::vector<int> votes(1'000'001);
    for (int i = 0; i < 1'000'001; i++) votes[i] = i % 2 == 0 ? 42 : i;
    int winner = 0;
    auto memory = tira::memory_of([&] { winner = majority(votes); });
    CHECK(winner == 42);
    MESSAGE("your function took ", memory.peak, " bytes with new");
    CHECK(memory.peak < 1000);
}
