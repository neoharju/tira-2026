// The tests of week 15. To run the tests of one task: ./w15_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <cstdlib>
#include <numeric>
#include <set>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

using namespace w15;

namespace {

using List = std::vector<int>;
using Pairs = std::vector<std::pair<int, int>>;

int number(tira::Random& random, int low, int high) {
    return static_cast<int>(random.number(low, high));
}

// Two different numbers from 0 to n - 1.
std::pair<int, int> two(tira::Random& random, int n) {
    int a = number(random, 0, n - 1);
    int b = (a + number(random, 1, n - 1)) % n;
    return {a, b};
}

// Simple components for small tests: a list with a number for each node.
struct Labels {
    List number;
    explicit Labels(int n) : number(static_cast<std::size_t>(n)) { std::iota(number.begin(), number.end(), 0); }
    bool same(int a, int b) const { return number[a] == number[b]; }
    void join(int a, int b) {
        int from = number[a];
        int to = number[b];
        for (int& x : number) {
            if (x == from) x = to;
        }
    }
    int count() const { return static_cast<int>(std::set<int>(number.begin(), number.end()).size()); }
};

}  // namespace

TEST_CASE("task1: a few choirs") {
    CHECK(count_songs({{1, 2}, {2, 3}, {5}, {1}}, {{0, 1}, {2, 3}, {1, 2}, {0, 3}}) == List{3, 2, 4, 4});
    CHECK(count_songs({{7}, {7}}, {{0, 1}, {1, 0}}) == List{1, 1});
    CHECK(count_songs({{}, {}, {4}}, {{0, 1}, {1, 2}}) == List{0, 1});
    CHECK(count_songs({{1, 1, 1}, {1'000'000'000, 0, 1'000'000'000}}, {{1, 0}}) == List{3});
    CHECK(count_songs({{1}, {2}}, {}) == List{});
}

TEST_CASE("task1: random choirs") {
    tira::Random random(1);
    for (int round = 0; round < 400; round++) {
        int n = 2 + round / 50;
        std::vector<List> songs;
        for (int i = 0; i < n; i++) songs.push_back(random.numbers(static_cast<std::size_t>(random.number(0, 4)), 0, 9));
        Pairs steps;
        for (int i = number(random, 1, 2 * n); i > 0; i--) steps.push_back(two(random, n));
        Labels choirs(n);
        List result;
        for (auto [a, b] : steps) {
            choirs.join(a, b);
            std::set<int> known;
            for (int i = 0; i < n; i++) {
                if (choirs.same(i, a)) known.insert(songs[i].begin(), songs[i].end());
            }
            result.push_back(static_cast<int>(known.size()));
        }
        CAPTURE(songs);
        CAPTURE(steps);
        REQUIRE(count_songs(songs, steps) == result);
    }
}

TEST_CASE("task1: a large choir") {
    tira::large_input("100,000 singers who come to one choir, one after the other");
    const int n = 100'000;
    std::vector<List> songs;
    for (int i = 0; i < n; i++) songs.push_back({i % 70'000, 1'000'000'000 - i % 50'000});
    // The large choir is sometimes the first one and sometimes the second one.
    Pairs steps;
    List result;
    for (int i = 1; i < n; i++) {
        if (i % 2 == 0) {
            steps.emplace_back(0, i);
        } else {
            steps.emplace_back(i, i - 1);
        }
        result.push_back(std::min(i + 1, 70'000) + std::min(i + 1, 50'000));
    }
    CHECK((count_songs(songs, steps) == result));
}

TEST_CASE("task2: a few islands") {
    CHECK(first_years(5, {{0, 1}, {2, 3}, {1, 2}}, {{0, 1}, {0, 3}, {3, 4}}) == List{0, 2, -1});
    CHECK(first_years(5, {{0, 1}, {2, 3}, {1, 2}}, {{3, 2}, {2, 0}, {4, 0}}) == List{1, 2, -1});
    CHECK(first_years(2, {}, {{0, 1}}) == List{-1});
    CHECK(first_years(2, {{1, 0}, {0, 1}, {1, 0}}, {{0, 1}, {1, 0}}) == List{0, 0});
    // The bridge of the year 2 closes a circle, so it doesn't change anything.
    CHECK(first_years(4, {{0, 1}, {1, 2}, {2, 0}, {3, 0}}, {{0, 2}, {2, 3}, {1, 2}}) == List{1, 3, 1});
    CHECK(first_years(3, {{0, 1}}, {}) == List{});
}

TEST_CASE("task2: random islands") {
    tira::Random random(2);
    for (int round = 0; round < 500; round++) {
        int n = 2 + round / 50;
        Pairs bridges;
        for (int i = number(random, 0, 2 * n); i > 0; i--) bridges.push_back(two(random, n));
        Pairs questions;
        List result;
        for (int i = 0; i < 6; i++) {
            auto [a, b] = two(random, n);
            questions.emplace_back(a, b);
            // Build all bridges again, until there's a way.
            Labels islands(n);
            int year = 0;
            while (year < static_cast<int>(bridges.size())) {
                islands.join(bridges[year].first, bridges[year].second);
                if (islands.same(a, b)) break;
                year++;
            }
            result.push_back(year < static_cast<int>(bridges.size()) ? year : -1);
        }
        CAPTURE(n);
        CAPTURE(bridges);
        CAPTURE(questions);
        REQUIRE(first_years(n, bridges, questions) == result);
    }
}

TEST_CASE("task2: many islands") {
    tira::large_input("100,000 islands and 200,000 questions");
    const int n = 100'000;
    tira::Random random(3);
    // All islands are in a row, and the bridge i leads from the island i - 1 to the island i. First come the bridges
    // with an odd number, then the ones that are divisible by 2 but not by 4, and so on.
    Pairs bridges;
    List year(n);
    for (int step = 1; step < n; step *= 2) {
        for (int i = step; i < n; i += 2 * step) {
            year[i] = static_cast<int>(bridges.size());
            bridges.emplace_back(i - 1, i);
        }
    }
    Pairs questions;
    List result;
    for (int i = 0; i < 200'000; i++) {
        auto [a, b] = two(random, n);
        questions.emplace_back(a, b);
        // The last bridge between a and b is the one whose number is divisible by the largest power of 2.
        int first = std::min(a, b) + 1;
        int last = std::max(a, b);
        while (last - (last & -last) >= first) last -= last & -last;
        result.push_back(year[last]);
    }
    CHECK((first_years(n, bridges, questions) == result));
    // Now each new island gets a bridge to the island 0.
    bridges.clear();
    for (int i = 1; i < n; i++) bridges.push_back(i % 2 == 0 ? std::pair(0, i) : std::pair(i, 0));
    result.clear();
    for (auto [a, b] : questions) result.push_back(std::max(a, b) - 1);
    CHECK((first_years(n, bridges, questions) == result));
}

TEST_CASE("task3: small puzzles") {
    CHECK(largest_parts(2, 3, {{0, 0}, {0, 2}, {1, 2}, {0, 1}}) == List{1, 1, 2, 4});
    CHECK(largest_parts(1, 1, {{0, 0}}) == List{1});
    CHECK(largest_parts(3, 3, {}) == List{});
    // The last piece of a row and the first piece of the next row aren't next to each other.
    CHECK(largest_parts(2, 3, {{0, 2}, {1, 0}}) == List{1, 1});
    CHECK(largest_parts(3, 3, {{0, 0}, {1, 1}, {2, 2}, {0, 1}, {2, 1}}) == List{1, 1, 1, 3, 5});
    CHECK(largest_parts(3, 1, {{0, 0}, {2, 0}, {1, 0}}) == List{1, 1, 3});
}

TEST_CASE("task3: random puzzles") {
    tira::Random random(4);
    for (int round = 0; round < 400; round++) {
        int height = number(random, 1, 2 + round / 100);
        int width = number(random, 1, 2 + round / 80);
        List places = random.permutation(height * width);
        places.resize(static_cast<std::size_t>(random.number(1, height * width)));
        std::vector<Piece> pieces;
        Pairs input;
        for (int place : places) {
            pieces.push_back({place / width, place % width});
            input.emplace_back(place / width, place % width);
        }
        List result;
        Labels parts(height * width);
        for (int count = 1; count <= static_cast<int>(places.size()); count++) {
            auto [y, x] = input[count - 1];
            for (int i = 0; i < count - 1; i++) {
                auto [other_y, other_x] = input[i];
                if (std::abs(y - other_y) + std::abs(x - other_x) == 1) parts.join(places[count - 1], places[i]);
            }
            int largest = 0;
            for (int i = 0; i < count; i++) {
                int size = 0;
                for (int j = 0; j < count; j++) size += parts.same(places[i], places[j]);
                largest = std::max(largest, size);
            }
            result.push_back(largest);
        }
        CAPTURE(height);
        CAPTURE(width);
        CAPTURE(input);
        REQUIRE(largest_parts(height, width, pieces) == result);
    }
}

TEST_CASE("task3: a large puzzle") {
    tira::large_input("a puzzle with 250,000 pieces");
    std::vector<Piece> pieces;
    List result;
    // First come the columns 0, 2, 4, ..., one after the other.
    for (int x = 0; x < 500; x += 2) {
        for (int y = 0; y < 500; y++) {
            pieces.push_back({y, x});
            result.push_back(std::min(static_cast<int>(pieces.size()), 500));
        }
    }
    // Then the pieces of the first row connect the columns with each other.
    for (int x = 1; x < 500; x += 2) {
        pieces.push_back({0, x});
        result.push_back(x == 499 ? 250 * 500 + 250 : (x + 1) / 2 * 501 + 500);
    }
    // At the end, the rest of the pieces come row by row.
    for (int y = 1; y < 500; y++) {
        for (int x = 1; x < 500; x += 2) {
            pieces.push_back({y, x});
            result.push_back(static_cast<int>(pieces.size()));
        }
    }
    CHECK((largest_parts(500, 500, pieces) == result));
}

TEST_CASE("task4: a few buildings") {
    const Pairs cables = {{0, 1}, {1, 2}, {2, 3}, {3, 4}, {4, 5}, {1, 4}};
    CHECK(with_electricity(6, cables, {0, 5}, {1, 4, 5, 0}) == List{6, 6, 3, 2});
    CHECK(with_electricity(6, cables, {3}, {2, 3}) == List{6, 1});
    CHECK(with_electricity(6, cables, {0, 1, 2, 3, 4, 5}, {0, 1, 2, 3, 4, 5}) == List{6, 6, 6, 6, 6, 6});
    CHECK(with_electricity(6, cables, {2}, {}) == List{});
    CHECK(with_electricity(3, {{0, 1}, {0, 1}}, {0}, {0, 1}) == List{2, 1});
    CHECK(with_electricity(4, {{0, 1}, {2, 3}}, {0}, {1, 0}) == List{2, 1});
}

TEST_CASE("task4: random storms") {
    tira::Random random(5);
    for (int round = 0; round < 500; round++) {
        int n = 2 + round / 70;
        Pairs cables;
        for (int i = number(random, 1, 2 * n); i > 0; i--) cables.push_back(two(random, n));
        List stations = random.permutation(n);
        stations.resize(static_cast<std::size_t>(random.number(1, std::min(n, 3))));
        List broken = random.permutation(static_cast<int>(cables.size()));
        broken.resize(static_cast<std::size_t>(random.number(1, static_cast<int>(cables.size()))));
        List result;
        std::set<int> gone;
        for (int position : broken) {
            gone.insert(position);
            Labels parts(n);
            for (int i = 0; i < static_cast<int>(cables.size()); i++) {
                if (!gone.contains(i)) parts.join(cables[i].first, cables[i].second);
            }
            int count = 0;
            for (int i = 0; i < n; i++) {
                count += std::any_of(stations.begin(), stations.end(), [&](int station) { return parts.same(i, station); });
            }
            result.push_back(count);
        }
        CAPTURE(n);
        CAPTURE(cables);
        CAPTURE(stations);
        CAPTURE(broken);
        REQUIRE(with_electricity(n, cables, stations, broken) == result);
    }
}

TEST_CASE("task4: a large storm") {
    tira::large_input("100,000 buildings and 199,998 cables, and all of them break");
    const int n = 100'000;
    // The buildings are in a row with a power station at both ends, and there are two cables between neighbours.
    Pairs cables;
    for (int i = 0; i + 1 < n; i++) cables.emplace_back(i, i + 1);
    for (int i = 0; i + 1 < n; i++) cables.emplace_back(i + 1, i);
    List broken;
    List result;
    // First, the second cable of each pair breaks, and nothing happens.
    for (int i = 0; i + 1 < n; i++) {
        broken.push_back(n - 1 + i);
        result.push_back(n);
    }
    // Then the other cables break from the middle to both ends. After the first one, each of them costs one building.
    int left = n / 2 - 1;
    int right = n / 2;
    for (int i = 0; i + 1 < n; i++) {
        broken.push_back(i % 2 == 0 && right + 1 < n ? right++ : left--);
        result.push_back(n - i);
    }
    CHECK((with_electricity(n, cables, {0, n - 1}, broken) == result));
}

TEST_CASE("task5: a few notes") {
    CHECK(count_wrong(3, {{0, 1, 1}, {1, 2, 1}, {0, 2, 0}, {2, 0, 1}}) == 1);
    CHECK(count_wrong(2, {{0, 1, 0}, {1, 0, 0}, {0, 1, 1}, {1, 0, 1}}) == 2);
    CHECK(count_wrong(2, {{0, 1, 1}, {1, 0, 1}}) == 1);
    CHECK(count_wrong(2, {}) == 0);
    // The second note contradicts the first one, so we throw it away. The third one is right, because it
    // only contradicts a note that we don't believe.
    CHECK(count_wrong(3, {{0, 1, 0}, {0, 1, 1}, {1, 0, 0}, {1, 2, 1}, {0, 2, 1}}) == 1);
    CHECK(count_wrong(4, {{0, 1, 1}, {2, 3, 1}, {1, 3, 0}, {0, 2, 0}, {0, 2, 1}, {2, 1, 1}}) == 1);
}

TEST_CASE("task5: random notes") {
    tira::Random random(6);
    for (int round = 0; round < 600; round++) {
        int n = 2 + round / 150;
        std::vector<Note> notes;
        std::vector<std::tuple<int, int, int>> input;
        for (int i = number(random, 1, 3 * n); i > 0; i--) {
            auto [a, b] = two(random, n);
            notes.push_back({a, b, number(random, 0, 1)});
            input.emplace_back(a, b, notes.back().later);
        }
        // Go through all possible shifts of all people, and keep the ones that fit to the notes.
        int count = 1;
        for (int i = 0; i < n; i++) count *= 3;
        List possible(static_cast<std::size_t>(count));
        std::iota(possible.begin(), possible.end(), 0);
        int wrong = 0;
        for (auto [a, b, later] : notes) {
            List left;
            for (int shifts : possible) {
                int rest = shifts;
                List shift;
                for (int i = 0; i < n; i++) {
                    shift.push_back(rest % 3);
                    rest /= 3;
                }
                if ((shift[a] + later) % 3 == shift[b]) left.push_back(shifts);
            }
            if (left.empty()) {
                wrong++;
            } else {
                possible = left;
            }
        }
        CAPTURE(n);
        CAPTURE(input);
        REQUIRE(count_wrong(n, notes) == wrong);
    }
}

TEST_CASE("task5: many notes") {
    tira::large_input("100,000 people and 200,000 notes");
    const int n = 100'000;
    tira::Random random(7);
    List shift = random.numbers(n, 0, 2);
    shift[0] = 0;
    std::vector<Note> notes;
    // The first notes are right, and they connect everybody. We need two different forms for them.
    for (int i = 1; i < n; i++) {
        int before = i % 2 == 0 ? 0 : i - 1;
        int later = (shift[i] - shift[before] + 3) % 3;
        if (later == 2) {
            notes.push_back({i, before, 1});
        } else {
            notes.push_back({before, i, later});
        }
    }
    // After this, we can check each note.
    int wrong = 0;
    while (notes.size() < 200'000) {
        auto [a, b] = two(random, n);
        int later = number(random, 0, 1);
        notes.push_back({a, b, later});
        wrong += (shift[a] + later) % 3 != shift[b];
    }
    CHECK(count_wrong(n, notes) == wrong);
}

TEST_CASE("task6: a few stars") {
    const std::vector<Star> stars = {{0, 0}, {2, 0}, {6, 0}, {6, 3}, {1, 9}};
    CHECK(largest_gap(stars, 2) == 61);
    CHECK(largest_gap(stars, 3) == 16);
    CHECK(largest_gap(stars, 4) == 9);
    CHECK(largest_gap(stars, 5) == 4);
    CHECK(largest_gap({{-10'000, -10'000}, {10'000, 10'000}}, 2) == 800'000'000);
    // The stars of a constellation can be far away from each other, if there are other stars between them.
    CHECK(largest_gap({{0, 0}, {3, 0}, {6, 0}, {9, 0}, {9, 4}}, 2) == 16);
}

TEST_CASE("task6: random stars") {
    tira::Random random(8);
    for (int round = 0; round < 300; round++) {
        int n = 2 + round / 60;
        int k = number(random, 2, std::min(n, 4));
        std::set<std::pair<int, int>> places;
        while (static_cast<int>(places.size()) < n) places.insert({number(random, 0, 9), number(random, 0, 9)});
        Pairs input(places.begin(), places.end());
        random.shuffle(input);
        std::vector<Star> stars;
        for (auto [x, y] : input) stars.push_back({x, y});
        // Try all ways to divide the stars into k groups.
        int count = 1;
        for (int i = 0; i < n; i++) count *= k;
        int best = 0;
        for (int groups = 0; groups < count; groups++) {
            List group;
            for (int i = 0, rest = groups; i < n; i++, rest /= k) group.push_back(rest % k);
            if (static_cast<int>(std::set<int>(group.begin(), group.end()).size()) < k) continue;
            int gap = 1'000'000;
            for (int i = 0; i < n; i++) {
                for (int j = 0; j < i; j++) {
                    int dx = stars[i].x - stars[j].x;
                    int dy = stars[i].y - stars[j].y;
                    if (group[i] != group[j]) gap = std::min(gap, dx * dx + dy * dy);
                }
            }
            best = std::max(best, gap);
        }
        CAPTURE(input);
        CAPTURE(k);
        REQUIRE(largest_gap(stars, k) == best);
    }
}

TEST_CASE("task6: many stars") {
    tira::large_input("1,000 stars");
    // Ten groups with 10 rows of stars. The distances inside a group are 10, and the groups are far away from each other.
    for (int columns : {3, 10}) {
        tira::Random random(9);
        std::vector<Star> stars;
        List gaps;
        int left = -9500;
        for (int group = 0; group < 10; group++) {
            for (int i = 0; i < 10 * columns; i++) stars.push_back({left + 10 * (i % columns), 10 * (i / columns)});
            int gap = 1800 + 7 * (group * group % 10);
            if (group < 9) gaps.push_back(gap);
            left += 10 * (columns - 1) + gap;
        }
        random.shuffle(stars);
        std::sort(gaps.begin(), gaps.end(), std::greater<>());
        CHECK(largest_gap(stars, 10) == gaps[8] * gaps[8]);
        CHECK(largest_gap(stars, 11) == 100);
        if (columns > 3) continue;
        CHECK(largest_gap(stars, 2) == gaps[0] * gaps[0]);
        CHECK(largest_gap(stars, 5) == gaps[3] * gaps[3]);
        CHECK(largest_gap(stars, 300) == 100);
    }
}

TEST_CASE("task7: a few roads") {
    using Prices = std::vector<long long>;
    CHECK(with_each_road(5, {{0, 1, 2}, {0, 2, 4}, {1, 2, 1}, {1, 3, 2}, {2, 4, 7}, {3, 4, 5}}) ==
          Prices{10, 12, 10, 10, 12, 10});
    CHECK(with_each_road(2, {{0, 1, 5}, {1, 0, 3}, {0, 1, 9}}) == Prices{5, 3, 9});
    CHECK(with_each_road(1, {}) == Prices{});
    CHECK(with_each_road(3, {{0, 1, 4}, {1, 2, 4}, {2, 0, 4}}) == Prices{8, 8, 8});
    CHECK(with_each_road(4, {{0, 1, 1'000'000'000}, {1, 2, 1'000'000'000}, {2, 3, 1'000'000'000}}) ==
          Prices{3'000'000'000, 3'000'000'000, 3'000'000'000});
}

TEST_CASE("task7: random roads") {
    tira::Random random(10);
    for (int round = 0; round < 300; round++) {
        int n = 2 + round / 80;
        int m = number(random, n - 1, n + 3);
        std::vector<Road> roads;
        std::vector<std::tuple<int, int, int>> input;
        // The first roads connect all villages.
        for (int i = 0; i < m; i++) {
            auto [a, b] = i + 1 < n ? std::pair(i + 1, number(random, 0, i)) : two(random, n);
            roads.push_back({a, b, number(random, 1, 9)});
        }
        random.shuffle(roads);
        for (auto [a, b, price] : roads) input.emplace_back(a, b, price);
        // Try all groups of roads.
        std::vector<long long> best(static_cast<std::size_t>(m), 1'000'000);
        for (int mask = 1; mask < (1 << m); mask++) {
            Labels parts(n);
            long long sum = 0;
            for (int i = 0; i < m; i++) {
                if (mask >> i & 1) {
                    parts.join(roads[i].a, roads[i].b);
                    sum += roads[i].price;
                }
            }
            if (parts.count() > 1) continue;
            for (int i = 0; i < m; i++) {
                if (mask >> i & 1) best[i] = std::min(best[i], sum);
            }
        }
        CAPTURE(n);
        CAPTURE(input);
        REQUIRE(with_each_road(n, roads) == best);
    }
}

TEST_CASE("task7: many roads") {
    tira::large_input("1,000 villages and 50,000 roads");
    const int n = 1000;
    tira::Random random(11);
    List name = random.permutation(n);
    List price = random.numbers(n - 1, 1, 1000);
    // The cheap roads form one long way through all villages, and all other roads are more expensive.
    struct Plan {
        Road road;
        long long result;
    };
    std::vector<Plan> plans;
    long long sum = std::accumulate(price.begin(), price.end(), 0LL);
    for (int i = 0; i + 1 < n; i++) plans.push_back({{name[i], name[i + 1], price[i]}, sum});
    while (plans.size() < 50'000) {
        auto [a, b] = two(random, n);
        int expensive = number(random, 1000, 1'000'000'000);
        int most = *std::max_element(price.begin() + std::min(a, b), price.begin() + std::max(a, b));
        plans.push_back({{name[a], name[b], expensive}, sum + expensive - most});
    }
    random.shuffle(plans);
    std::vector<Road> roads;
    std::vector<long long> result;
    for (const Plan& plan : plans) {
        roads.push_back(plan.road);
        result.push_back(plan.result);
    }
    CHECK((with_each_road(n, roads) == result));
}

TEST_CASE("task8: a few copies") {
    CHECK(fewest_mistakes({"cat", "dog", "cot", "dot"}) == 3);
    CHECK(fewest_mistakes({"cat", "dog"}) == 3);
    CHECK(fewest_mistakes({"cat"}) == 0);
    CHECK(fewest_mistakes({"cat", "cat", "cat"}) == 0);
    CHECK(fewest_mistakes({"aaaa", "bbbb", "aabb", "abab"}) == 6);
    CHECK(fewest_mistakes({"abcd", "abce", "abfd", "agcd", "hbcd"}) == 4);
}

TEST_CASE("task8: random copies") {
    tira::Random random(12);
    for (int round = 0; round < 400; round++) {
        int n = 1 + round / 50;
        std::vector<std::string> copies;
        for (int i = 0; i < n; i++) copies.push_back(random.text(static_cast<std::size_t>(1 + round / 80), "abc"));
        // All pairs, from the smallest difference to the largest one.
        int result = 0;
        Labels parts(n);
        for (int difference = 0; difference <= 1 + round / 80; difference++) {
            for (int i = 0; i < n; i++) {
                for (int j = 0; j < i; j++) {
                    int mistakes = 0;
                    for (std::size_t place = 0; place < copies[i].size(); place++) {
                        mistakes += copies[i][place] != copies[j][place];
                    }
                    if (mistakes == difference && !parts.same(i, j)) {
                        parts.join(i, j);
                        result += difference;
                    }
                }
            }
        }
        CAPTURE(copies);
        REQUIRE(fewest_mistakes(copies) == result);
    }
}

TEST_CASE("task8: many copies") {
    tira::large_input("1,000 copies with 40 letters");
    // Each new text changes two letters of an older one, and no text comes twice. The number of the letter b is always
    // even, so two texts never differ at only one place, and we need exactly two mistakes for each copy.
    tira::Random random(13);
    std::vector<std::string> copies = {std::string(40, 'a')};
    std::set<std::string> known(copies.begin(), copies.end());
    while (copies.size() < 1000) {
        std::string copy = copies[number(random, 0, static_cast<int>(copies.size()) - 1)];
        auto [i, j] = two(random, 40);
        for (int place : {i, j}) copy[place] = copy[place] == 'a' ? 'b' : 'a';
        if (known.insert(copy).second) copies.push_back(copy);
    }
    random.shuffle(copies);
    int result = 0;
    tira::Memory memory = tira::memory_of([&] { result = fewest_mistakes(copies); });
    CHECK(result == 2 * 999);
    // With the differences of all pairs in a list, the function would need several megabytes.
    CHECK(memory.peak <= 1'000'000);
}
