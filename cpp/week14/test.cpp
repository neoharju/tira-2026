// The tests of week 14. To run the tests of one task: ./w14_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <functional>
#include <map>
#include <numeric>
#include <print>
#include <set>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

using namespace w14;

namespace {

constexpr int billion = 1'000'000'000;

int number(tira::Random& random, int low, int high) {
    return static_cast<int>(random.number(low, high));
}

// About m random edges between n nodes.
std::vector<Edge> random_edges(tira::Random& random, int n, int m, int low, int high) {
    std::vector<Edge> edges;
    for (int i = 0; i < m; i++) {
        int a = number(random, 0, n - 1);
        int b = number(random, 0, n - 1);
        if (a != b) edges.push_back({a, b, number(random, low, high)});
    }
    return edges;
}

// The edges in a form that can be printed: (from, to, weight).
std::vector<std::tuple<int, int, int>> show(const std::vector<Edge>& edges) {
    std::vector<std::tuple<int, int, int>> list;
    for (auto [a, b, weight] : edges) list.emplace_back(a, b, weight);
    return list;
}

const std::vector<Edge> figure = {{0, 1, 8}, {0, 2, 1}, {1, 4, 5}, {2, 1, 4}, {2, 3, 2}, {3, 1, 1}, {3, 4, 3}};

}  // namespace

TEST_CASE("task1: a few flights") {
    CHECK(cheapest_trip(5, figure, 0, 4, 1) == -1);
    CHECK(cheapest_trip(5, figure, 0, 4, 2) == 13);
    CHECK(cheapest_trip(5, figure, 0, 4, 3) == 6);
    CHECK(cheapest_trip(5, figure, 0, 4, 100) == 6);
    CHECK(cheapest_trip(5, figure, 0, 1, 1) == 8);
    CHECK(cheapest_trip(5, figure, 0, 1, 2) == 5);
    CHECK(cheapest_trip(5, figure, 0, 1, 3) == 4);
    CHECK(cheapest_trip(5, figure, 4, 0, 10) == -1);
    CHECK(cheapest_trip(2, {{0, 1, 7}, {0, 1, 5}, {0, 1, 6}}, 0, 1, 1) == 5);
    CHECK(cheapest_trip(4, {{0, 1, billion}, {1, 2, billion}, {2, 3, billion}}, 0, 3, 3) == 3'000'000'000);
}

TEST_CASE("task1: random flights") {
    tira::Random random(1);
    for (int round = 0; round < 600; round++) {
        int n = 2 + round / 120;
        std::vector<Edge> flights = random_edges(random, n, number(random, 0, 2 * n), 0, 9);
        int most = number(random, 1, 5);
        // Try all trips with at most `most` flights.
        long long best = -1;
        auto fly = [&](this const auto& self, int city, long long price, int left) -> void {
            if (city == n - 1 && (best == -1 || price < best)) best = price;
            if (left == 0) return;
            for (auto [a, b, weight] : flights) {
                if (a == city) self(b, price + weight, left - 1);
            }
        };
        fly(0, 0, most);
        CAPTURE(n);
        CAPTURE(show(flights));
        CAPTURE(most);
        REQUIRE(cheapest_trip(n, flights, 0, n - 1, most) == best);
    }
}

TEST_CASE("task1: many flights") {
    tira::large_input("1,000 cities and 10,000 flights, and at most 100 of them");
    tira::Random random(2);
    // A flight to the next city costs 1, and a flight to the city 20 places further costs 100. To get from 0 to 999
    // with at most 100 flights, we need 48 long ones and 39 short ones.
    std::vector<Edge> flights;
    for (int i = 0; i < 1000; i++) {
        if (i + 1 < 1000) flights.push_back({i, i + 1, 1});
        if (i + 20 < 1000) flights.push_back({i, i + 20, 100});
    }
    while (flights.size() < 10'000) {
        int a = number(random, 0, 999);
        int b = number(random, 0, 999);
        if (a != b) flights.push_back({a, b, billion});
    }
    random.shuffle(flights);
    CHECK(cheapest_trip(1000, flights, 0, 999, 100) == 48 * 100 + 39);
    CHECK(cheapest_trip(1000, flights, 0, 999, 87) == 48 * 100 + 39);
    CHECK(cheapest_trip(1000, flights, 0, 999, 86) == 49 * 100 + 19);
}

TEST_CASE("task2: a few rules") {
    using Times = std::vector<long long>;
    CHECK(plan(3, {{0, 2, 60, 90}, {1, 2, 20, 30}}) == Times{0, 30, 60});
    CHECK(plan(3, {}) == Times{0, 0, 0});
    CHECK(plan(2, {{0, 1, 5, 5}}) == Times{0, 5});
    CHECK(plan(2, {{0, 1, 0, 5}, {1, 0, 0, 5}}) == Times{0, 0});
    CHECK(plan(3, {{1, 2, 10, 20}, {0, 1, 10, 20}}) == Times{0, 10, 20});
    CHECK(plan(3, {{0, 1, 10, 20}, {1, 2, 10, 20}, {0, 2, 30, 100}}) == Times{0, 10, 30});
    // Here the step 0 has to wait, because the step 2 begins at the time 50 at the earliest.
    CHECK(plan(3, {{1, 2, 50, 50}, {0, 2, 0, 10}}) == Times{40, 0, 50});
    std::println("Now there are rules that contradict each other. If the output ends here, your code doesn't notice it.");
    std::fflush(stdout);
    CHECK(plan(2, {{0, 1, 5, 6}, {0, 1, 7, 9}}) == Times{});
    CHECK(plan(2, {{0, 1, 1, 9}, {1, 0, 1, 9}}) == Times{});
    CHECK(plan(4, {{0, 1, 10, 20}, {1, 2, 10, 20}, {0, 2, 0, 15}}) == Times{});
}

TEST_CASE("task2: random rules") {
    std::println("Some of the random rules contradict each other. If the output ends here, your code doesn't notice it.");
    std::fflush(stdout);
    tira::Random random(3);
    int possible = 0;
    for (int round = 0; round < 300; round++) {
        int n = 2 + round / 120;
        std::vector<Rule> rules;
        std::vector<std::tuple<int, int, int, int>> input;
        for (int i = number(random, 0, 2 * n); i > 0; i--) {
            int a = number(random, 0, n - 1);
            int b = (a + number(random, 1, n - 1)) % n;
            int least = number(random, 0, 4);
            rules.push_back({a, b, least, least + number(random, 0, 5)});
            input.emplace_back(a, b, least, rules.back().most);
        }
        // Try all times from 0 to 12 for each step. No step has to begin later than this.
        std::vector<long long> result;
        std::vector<long long> times(static_cast<std::size_t>(n));
        auto keeps = [&](const Rule& rule) {
            long long wait = times[rule.b] - times[rule.a];
            return rule.least <= wait && wait <= rule.most;
        };
        auto choose = [&](this const auto& self, int step) -> void {
            if (step == n) {
                if (!std::all_of(rules.begin(), rules.end(), keeps)) return;
                if (result.empty()) result = times;
                for (int i = 0; i < n; i++) result[i] = std::min(result[i], times[i]);
                return;
            }
            for (int time = 0; time <= 4 * (n - 1); time++) {
                times[step] = time;
                self(step + 1);
            }
        };
        choose(0);
        possible += !result.empty();
        CAPTURE(n);
        CAPTURE(input);
        REQUIRE(plan(n, rules) == result);
    }
    CHECK(possible > 100);
    CHECK(possible < 250);
}

TEST_CASE("task2: a long recipe") {
    tira::large_input("1,000 steps and 5,000 rules in an unfavourable order");
    // Each step begins at least 10 minutes after the one before it, and the rules begin with the last step.
    std::vector<Rule> rules;
    std::vector<long long> result(1000);
    for (int i = 999; i > 0; i--) {
        rules.push_back({i - 1, i, 10, 100});
        result[i] = 10 * i;
    }
    for (int i = 0; i < 4000; i++) rules.push_back({i % 900, i % 900 + 100, 100, 100'000});
    CHECK((plan(1000, rules) == result));
    // From the first step to the last one, we need at least 9990 minutes, so 9000 minutes are too few.
    rules.push_back({0, 999, 0, 9000});
    CHECK((plan(1000, rules) == std::vector<long long>{}));
}

TEST_CASE("task3: a few islands") {
    using Times = std::vector<long long>;
    CHECK(arrivals(3, {{0, 1, 10, 20, 15}, {1, 2, 5, 20, 10}}, 0) == Times{0, 25, 35});
    CHECK(arrivals(3, {{0, 1, 10, 20, 15}, {1, 2, 5, 20, 10}}, 1) == Times{-1, 0, 15});
    CHECK(arrivals(1, {}, 0) == Times{0});
    // The first ferry leaves at the time 0, and we can take it. The next one leaves exactly when we arrive.
    CHECK(arrivals(3, {{0, 1, 0, 7, 14}, {1, 2, 0, 7, 1}}, 0) == Times{0, 14, 15});
    // We arrive long before the first ferry, or just after a ferry has left.
    CHECK(arrivals(3, {{0, 1, 0, 1, 1}, {1, 2, 100, 5, 1}}, 0) == Times{0, 1, 101});
    CHECK(arrivals(3, {{0, 1, 0, 1, 6}, {1, 2, 5, 100, 1}}, 0) == Times{0, 6, 106});
    // The direct line is slower than the way through the island 1.
    CHECK(arrivals(3, {{0, 2, 0, 5, 50}, {0, 1, 0, 5, 10}, {1, 2, 0, 5, 10}}, 0) == Times{0, 10, 20});
    CHECK(arrivals(4, {{0, 1, billion, 1, billion}, {1, 2, billion, billion, billion}, {2, 3, 1, billion, billion}}, 0) ==
          Times{0, 2'000'000'000, 3'000'000'000, 4'000'000'001});
}

TEST_CASE("task3: random islands") {
    tira::Random random(4);
    for (int round = 0; round < 600; round++) {
        int n = 1 + round / 60;
        std::vector<Line> lines;
        std::vector<std::tuple<int, int, int, int, int>> input;
        for (int i = number(random, 0, 3 * n); i > 0 && n > 1; i--) {
            int a = number(random, 0, n - 1);
            int b = (a + number(random, 1, n - 1)) % n;
            lines.push_back({a, b, number(random, 0, 20), number(random, 1, 10), number(random, 1, 15)});
            input.emplace_back(a, b, lines.back().first, lines.back().period, lines.back().duration);
        }
        int start = number(random, 0, n - 1);
        // Go through all lines until nothing changes, and look for each ferry from the first one on.
        std::vector<long long> result(static_cast<std::size_t>(n), -1);
        result[start] = 0;
        for (bool changed = true; changed;) {
            changed = false;
            for (auto [a, b, first, period, duration] : lines) {
                if (result[a] == -1) continue;
                long long time = first;
                while (time < result[a]) time += period;
                if (result[b] == -1 || time + duration < result[b]) {
                    result[b] = time + duration;
                    changed = true;
                }
            }
        }
        CAPTURE(n);
        CAPTURE(input);
        CAPTURE(start);
        REQUIRE(arrivals(n, lines, start) == result);
    }
}

TEST_CASE("task3: many islands") {
    tira::large_input("100,000 islands and 200,000 lines");
    const int n = 100'000;
    std::vector<Line> lines;
    std::vector<long long> result(n);
    // A line from each island to the next one with a ferry every 10 minutes that needs 7 minutes. The other lines
    // go further, but they're too slow. They begin with the last island, which is an unfavourable order.
    for (int i = n - 1; i >= 0; i--) {
        if (i + 1 < n) lines.push_back({i, i + 1, 0, 10, 7});
        if (i + 2 < n) lines.push_back({i, i + 2, 0, 10, 1000});
        result[i] = i == 0 ? 0 : 10LL * (i - 1) + 7;
    }
    CHECK((arrivals(n, lines, 0) == result));
    // Now all numbers are large, and we always arrive just after a ferry has left. The other lines go back.
    for (Line& line : lines) {
        if (line.to == line.from + 2) std::swap(line.from, line.to);
        line = {line.from, line.to, 0, billion, 1};
    }
    for (int i = 1; i < n; i++) result[i] = 1LL * billion * (i - 1) + 1;
    CHECK((arrivals(n, lines, 0) == result));
}

TEST_CASE("task4: a few harbours") {
    CHECK(highest_mast(4, {{0, 1, 9}, {1, 3, 4}, {0, 2, 6}, {2, 3, 7}}, 0, 3) == 6);
    CHECK(highest_mast(4, {{0, 1, 9}, {1, 3, 4}, {0, 2, 6}, {2, 3, 7}}, 3, 0) == 6);
    CHECK(highest_mast(4, {{0, 1, 9}, {1, 3, 4}, {0, 2, 6}, {2, 3, 7}}, 1, 2) == 6);
    CHECK(highest_mast(2, {{1, 0, billion}}, 0, 1) == billion);
    CHECK(highest_mast(2, {}, 0, 1) == 0);
    CHECK(highest_mast(3, {{0, 1, 5}}, 0, 2) == 0);
    CHECK(highest_mast(3, {{0, 2, 1}, {0, 1, 3}, {1, 2, 2}, {1, 2, 3}}, 0, 2) == 3);
}

TEST_CASE("task4: random harbours") {
    tira::Random random(5);
    for (int round = 0; round < 600; round++) {
        int n = 2 + round / 60;
        std::vector<Edge> canals = random_edges(random, n, number(random, 0, 3 * n), 1, 2 + round / 20);
        // Try all heights, and go through all canals until nothing changes.
        int result = 0;
        for (int mast = 1; mast <= 2 + round / 20; mast++) {
            std::vector<bool> reached(static_cast<std::size_t>(n));
            reached[0] = true;
            for (bool changed = true; changed;) {
                changed = false;
                for (auto [a, b, height] : canals) {
                    if (height >= mast && reached[a] != reached[b]) {
                        reached[a] = reached[b] = true;
                        changed = true;
                    }
                }
            }
            if (reached[n - 1]) result = mast;
        }
        CAPTURE(n);
        CAPTURE(show(canals));
        REQUIRE(highest_mast(n, canals, 0, n - 1) == result);
    }
}

TEST_CASE("task4: many harbours") {
    tira::large_input("100,000 harbours and 200,000 canals");
    const int n = 100'000;
    tira::Random random(6);
    std::vector<Edge> canals;
    // One long canal with a low bridge in the middle, and a way round this bridge.
    for (int i = 0; i + 1 < n; i++) canals.push_back({i, i + 1, i == n / 2 ? 20 : 50 + i % 7});
    canals.push_back({n / 2 + 1000, n / 2 - 1000, 35});
    while (canals.size() < 200'000) {
        int a = number(random, 0, n - 1);
        int b = number(random, 0, n - 1);
        if (a != b) canals.push_back({a, b, number(random, 1, 30)});
    }
    random.shuffle(canals);
    CHECK(highest_mast(n, canals, 0, n - 1) == 35);
    CHECK(highest_mast(n, canals, 0, n / 2 - 1) == 50);
}

TEST_CASE("task5: a few streets") {
    using Streets = std::vector<int>;
    CHECK(possible_streets(5, figure, 0, 4) == Streets{1, 4, 6});
    std::vector<Edge> changed = figure;
    changed[2].weight = 2;
    CHECK(possible_streets(5, changed, 0, 4) == Streets{1, 2, 4, 5, 6});
    CHECK(possible_streets(5, figure, 4, 0) == Streets{});
    CHECK(possible_streets(2, {{0, 1, 3}, {0, 1, 3}, {0, 1, 4}, {1, 0, 3}}, 0, 1) == Streets{0, 1});
    CHECK(possible_streets(3, {{0, 1, billion}, {1, 2, billion}, {0, 2, billion}}, 0, 2) == Streets{2});
    CHECK(possible_streets(4, {{0, 1, billion}, {1, 2, billion}, {2, 3, billion}}, 0, 3) == Streets{0, 1, 2});
    // The street 1 begins on the shortest way, but it doesn't lead to the stadium.
    CHECK(possible_streets(4, {{0, 1, 2}, {1, 2, 1}, {1, 3, 2}}, 0, 3) == Streets{0, 2});
}

TEST_CASE("task5: random streets") {
    tira::Random random(7);
    for (int round = 0; round < 600; round++) {
        int n = 2 + round / 120;
        std::vector<Edge> streets = random_edges(random, n, number(random, 0, 3 * n), 1, 4);
        // Try all ways that don't come to a crossing twice.
        long long best = -1;
        std::set<int> result;
        std::vector<int> way;
        std::vector<bool> used(static_cast<std::size_t>(n));
        auto go = [&](this const auto& self, int crossing, long long length) -> void {
            if (crossing == n - 1) {
                if (best == -1 || length < best) {
                    best = length;
                    result.clear();
                }
                if (length == best) result.insert(way.begin(), way.end());
                return;
            }
            used[crossing] = true;
            for (int i = 0; i < static_cast<int>(streets.size()); i++) {
                auto [a, b, weight] = streets[i];
                if (a == crossing && !used[b]) {
                    way.push_back(i);
                    self(b, length + weight);
                    way.pop_back();
                }
            }
            used[crossing] = false;
        };
        go(0, 0);
        CAPTURE(n);
        CAPTURE(show(streets));
        REQUIRE(possible_streets(n, streets, 0, n - 1) == std::vector<int>(result.begin(), result.end()));
    }
}

TEST_CASE("task5: many streets") {
    tira::large_input("100,000 crossings and 200,000 streets, with a huge number of shortest ways");
    // From the crossing 3k to 3k + 3, we can go through 3k + 1 or through 3k + 2.
    const int parts = 33'333;
    std::vector<Edge> streets;
    std::vector<int> result;
    for (int k = 0; k < parts; k++) {
        int a = 3 * k;
        for (Edge edge : {Edge{a, a + 1, 2}, Edge{a, a + 2, 3}, Edge{a + 1, a + 3, 5}, Edge{a + 2, a + 3, 4}}) {
            result.push_back(static_cast<int>(streets.size()));
            streets.push_back(edge);
        }
        streets.push_back({a, a + 3, 8});      // a little too long
        streets.push_back({a + 3, a + 1, 1});  // it goes back
    }
    CHECK((possible_streets(3 * parts + 1, streets, 0, 3 * parts) == result));
}

TEST_CASE("task6: a few places") {
    CHECK(fastest_trip(3, {{0, 1, 60}, {1, 2, 60}}, {1, 3, 1}, 0, 2) == 180);
    CHECK(fastest_trip(3, {{0, 1, 60}, {1, 2, 60}}, {1, 3, 1}, 2, 0) == 180);
    CHECK(fastest_trip(2, {{0, 1, 100}}, {5, 5}, 0, 1) == 100);
    CHECK(fastest_trip(2, {{0, 1, 101}}, {5, 5}, 0, 1) == -1);
    CHECK(fastest_trip(2, {}, {5, 5}, 0, 1) == -1);
    CHECK(fastest_trip(1, {}, {5}, 0, 0) == 0);
    // At the place 1, a percent takes 10 minutes, so it's better to charge only 20 percent there, and more at 2.
    CHECK(fastest_trip(4, {{0, 1, 60}, {1, 2, 60}, {2, 3, 60}}, {1, 10, 1, 1}, 0, 3) == 180 + 200 + 60);
    // At the place 1, charging is quick, so it's worth a detour of 20 kilometres.
    CHECK(fastest_trip(4, {{0, 2, 90}, {0, 1, 50}, {1, 2, 60}, {2, 3, 40}}, {1, 1, 100, 1}, 0, 3) == 150 + 50);
}

TEST_CASE("task6: random places") {
    tira::Random random(8);
    for (int round = 0; round < 80; round++) {
        int n = 2 + round / 20;
        std::vector<Edge> roads = random_edges(random, n, number(random, 1, 2 * n), 1, 110);
        std::vector<int> charge = random.numbers(static_cast<std::size_t>(n), 1, 9);
        // time[place][battery], until nothing changes any more.
        std::vector<std::vector<int>> time(static_cast<std::size_t>(n), std::vector<int>(101, billion));
        time[0][100] = 0;
        for (bool changed = true; changed;) {
            changed = false;
            auto better = [&](int& old, int value) {
                if (value < old) {
                    old = value;
                    changed = true;
                }
            };
            for (int place = 0; place < n; place++) {
                for (int battery = 0; battery < 100; battery++) {
                    better(time[place][battery + 1], time[place][battery] + charge[place]);
                }
            }
            for (auto [a, b, length] : roads) {
                for (int battery = length; battery <= 100; battery++) {
                    better(time[b][battery - length], time[a][battery] + length);
                    better(time[a][battery - length], time[b][battery] + length);
                }
            }
        }
        int result = *std::min_element(time[n - 1].begin(), time[n - 1].end());
        if (result >= billion) result = -1;
        CAPTURE(n);
        CAPTURE(show(roads));
        CAPTURE(charge);
        REQUIRE(fastest_trip(n, roads, charge, 0, n - 1) == result);
    }
}

TEST_CASE("task6: a long trip") {
    tira::large_input("300 places and 600 roads");
    std::vector<Edge> roads;
    std::vector<int> charge;
    // Roads of 50 kilometres from each place to the next one. Charging is quick at the even places. We need 14,950
    // percent, and 100 of them are in the battery at the beginning.
    for (int i = 0; i < 300; i++) {
        if (i + 1 < 300) roads.push_back({i + 1, i, 50});
        charge.push_back(i % 2 == 0 ? 1 : 5);
        if (i + 5 < 300) roads.push_back({i, i + 5, 101});  // too long for a full battery
    }
    CHECK(fastest_trip(300, roads, charge, 0, 299) == 14'950 + 14'850);
}

TEST_CASE("task7: small warehouses") {
    const std::vector<std::string> map = {
        ".#....",
        ".#.##.",
        "...##.",
        ".#..#.",
    };
    CHECK(fewest_turns(map, {0, 0}, {3, 5}) == 4);
    CHECK(fewest_turns(map, {0, 0}, {3, 0}) == 0);
    CHECK(fewest_turns(map, {0, 0}, {2, 2}) == 1);
    CHECK(fewest_turns(map, {0, 0}, {0, 0}) == 0);
    CHECK(fewest_turns(map, {3, 3}, {0, 5}) == 2);
    CHECK(fewest_turns({".#."}, {0, 0}, {0, 2}) == -1);
    CHECK(fewest_turns({"....", "....", "...."}, {0, 0}, {2, 3}) == 1);
    // The shortest way has 8 steps and 5 turns, but there's a way with 10 steps and only 4 turns.
    CHECK(fewest_turns({"...#.#", ".#..#.", "..#...", "....#."}, {0, 0}, {3, 5}) == 4);
}

TEST_CASE("task7: random warehouses") {
    tira::Random random(9);
    const std::vector<std::pair<int, int>> directions = {{-1, 0}, {1, 0}, {0, -1}, {0, 1}};
    for (int round = 0; round < 500; round++) {
        int height = number(random, 1, 2 + round / 100);
        int width = number(random, 1, 2 + round / 80);
        std::vector<std::string> map;
        for (int y = 0; y < height; y++) map.push_back(random.text(static_cast<std::size_t>(width), "..#"));
        map[0][0] = '.';
        map[height - 1][width - 1] = '.';
        // turns[direction][y][x], until nothing changes any more.
        std::vector turns(4, std::vector(static_cast<std::size_t>(height), std::vector<int>(static_cast<std::size_t>(width), billion)));
        for (auto& table : turns) table[0][0] = 0;
        for (bool changed = true; changed;) {
            changed = false;
            for (int y = 0; y < height; y++) {
                for (int x = 0; x < width; x++) {
                    for (int from = 0; from < 4; from++) {
                        for (int to = 0; to < 4; to++) {
                            int next_y = y + directions[to].first;
                            int next_x = x + directions[to].second;
                            if (next_y < 0 || next_y >= height || next_x < 0 || next_x >= width) continue;
                            if (map[next_y][next_x] == '#') continue;
                            int value = turns[from][y][x] + (from != to);
                            if (value < turns[to][next_y][next_x]) {
                                turns[to][next_y][next_x] = value;
                                changed = true;
                            }
                        }
                    }
                }
            }
        }
        int result = billion;
        for (const auto& table : turns) result = std::min(result, table[height - 1][width - 1]);
        if (result == billion) result = -1;
        CAPTURE(map);
        REQUIRE(fewest_turns(map, {0, 0}, {height - 1, width - 1}) == result);
    }
}

TEST_CASE("task7: large warehouses") {
    tira::large_input("two maps with 300 rows and 300 columns");
    std::vector<std::string> map(300, std::string(300, '.'));
    CHECK(fewest_turns(map, {0, 0}, {299, 299}) == 1);
    // Long shelves in every second row, and each of them has a gap, first on the right and then on the left.
    for (int y = 1; y < 299; y += 2) {
        map[y] = std::string(300, '#');
        map[y][y % 4 == 1 ? 299 : 0] = '.';
    }
    map[299] = std::string(300, '#');
    // There are 149 gaps, and we need two turns for each of them.
    CHECK(fewest_turns(map, {0, 0}, {298, 0}) == 298);
}

TEST_CASE("task8: a few stations") {
    const std::vector<int> opens = {1, 5, 1};
    const std::vector<Edge> tracks = {{0, 1, 4}, {1, 2, 3}, {0, 2, 10}};
    CHECK(travel_times(opens, tracks, {{0, 2, 4}, {0, 2, 5}}) == std::vector<int>{10, 7});
    CHECK(travel_times(opens, tracks, {{2, 0, 5}, {2, 0, 4}, {2, 0, 5}}) == std::vector<int>{7, 10, 7});
    CHECK(travel_times(opens, tracks, {{0, 2, 0}, {0, 1, 4}, {1, 0, 4}, {1, 0, 5}}) == std::vector<int>{-1, -1, -1, 4});
    CHECK(travel_times(opens, tracks, {{0, 0, 0}, {0, 0, 1}, {1, 1, 3}, {1, 1, 9}}) == std::vector<int>{-1, 0, -1, 0});
    CHECK(travel_times({0, 0}, {}, {{0, 1, billion}}) == std::vector<int>{-1});
    CHECK(travel_times({0, 0}, {{0, 1, 7}, {1, 0, 5}, {0, 1, 6}}, {{0, 1, 0}, {1, 0, 0}}) == std::vector<int>{5, 5});
}

TEST_CASE("task8: random stations") {
    tira::Random random(10);
    for (int round = 0; round < 500; round++) {
        int n = 1 + round / 70;
        std::vector<int> opens = random.numbers(static_cast<std::size_t>(n), 0, 5);
        std::vector<Edge> tracks = random_edges(random, n, number(random, 0, 2 * n), 1, 9);
        std::vector<Question> questions;
        std::vector<std::tuple<int, int, int>> input;
        std::vector<int> result;
        for (int i = 0; i < 8; i++) {
            Question question = {number(random, 0, n - 1), number(random, 0, n - 1), number(random, 0, 6)};
            questions.push_back(question);
            input.emplace_back(question.from, question.to, question.day);
            // Go through all open tracks until nothing changes.
            std::vector<int> time(static_cast<std::size_t>(n), billion);
            if (opens[question.from] <= question.day) time[question.from] = 0;
            for (bool changed = true; changed;) {
                changed = false;
                for (auto [a, b, minutes] : tracks) {
                    if (opens[a] > question.day || opens[b] > question.day) continue;
                    for (auto [from, to] : {std::pair(a, b), std::pair(b, a)}) {
                        if (time[from] + minutes < time[to]) {
                            time[to] = time[from] + minutes;
                            changed = true;
                        }
                    }
                }
            }
            result.push_back(time[question.to] >= billion ? -1 : time[question.to]);
        }
        CAPTURE(opens);
        CAPTURE(show(tracks));
        CAPTURE(input);
        REQUIRE(travel_times(opens, tracks, questions) == result);
    }
}

TEST_CASE("task8: a large metro") {
    tira::large_input("150 stations and 200,000 questions");
    // There's one long line, and its stations open one after the other. From each of them to the next one, a train
    // needs 2 minutes. There are also two central stations with a track to each station of the line. The first one
    // opens in the middle, and its tracks need 20 minutes. The second one opens at the end, and its tracks need 5.
    tira::Random random(11);
    std::vector<int> name = random.permutation(150);  // name[i] is the number of the station that opens as the i-th one
    std::vector<int> opens(150);
    for (int i = 0; i < 150; i++) opens[name[i]] = 1000 * i;
    std::vector<int> line;
    for (int i = 0; i < 149; i++) {
        if (i != 75) line.push_back(i);
    }
    std::vector<Edge> tracks;
    for (int i = 0; i < 148; i++) {
        if (i + 1 < 148) tracks.push_back({name[line[i]], name[line[i + 1]], 2});
        tracks.push_back({name[line[i]], name[75], 20});
        tracks.push_back({name[149], name[line[i]], 5});
    }
    std::vector<Question> questions;
    std::vector<int> result;
    for (int i = 0; i < 200'000; i++) {
        int a = number(random, 0, 147);
        int b = number(random, 0, 147);
        int day = number(random, 0, 160'000);
        questions.push_back({name[line[a]], name[line[b]], day});
        int time = 2 * std::abs(a - b);
        if (day >= 75'000) time = std::min(time, 40);
        if (day >= 149'000) time = std::min(time, 10);
        if (a == b) time = 0;
        result.push_back(day < 1000 * line[a] || day < 1000 * line[b] ? -1 : time);
    }
    CHECK((travel_times(opens, tracks, questions) == result));
}
