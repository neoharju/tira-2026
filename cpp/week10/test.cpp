// The tests of week 10. To run the tests of one task: ./w10_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <cstdlib>
#include <set>
#include <string>
#include <utility>
#include <vector>

using namespace w10;

namespace {

int number(tira::Random& random, int low, int high) {
    return static_cast<int>(random.number(low, high));
}

}  // namespace

namespace {
using Pairs = std::vector<std::pair<int, int>>;

std::vector<Station> to_stations(const Pairs& pairs) {
    std::vector<Station> stations;
    for (auto [position, price] : pairs) stations.push_back({position, price});
    return stations;
}

// Tries all groups of stations.
int cheapest_trip_slow(const Pairs& stations, int range, int end) {
    int n = static_cast<int>(stations.size());
    int best = -1;
    for (int mask = 0; mask < (1 << n); mask++) {
        int position = 0;
        int cost = 0;
        bool possible = true;
        for (int i = 0; i < n; i++) {
            if (!((mask >> i) & 1)) continue;
            possible = possible && stations[i].first - position <= range;
            position = stations[i].first;
            cost += stations[i].second;
        }
        possible = possible && end - position <= range;
        if (possible && (best == -1 || cost < best)) best = cost;
    }
    return best;
}

// The same with a sorted set that has the costs of all stops within the range.
int cheapest_trip_fast(const Pairs& stations, int range, int end) {
    Pairs stops = {{0, 0}};
    stops.insert(stops.end(), stations.begin(), stations.end());
    stops.push_back({end, 0});
    std::multiset<int> reachable = {0};
    std::vector<int> cost = {0};
    std::size_t first = 0;
    for (std::size_t i = 1; i < stops.size(); i++) {
        for (; stops[i].first - stops[first].first > range; first++) {
            if (cost[first] >= 0) reachable.erase(reachable.find(cost[first]));
        }
        cost.push_back(reachable.empty() ? -1 : *reachable.begin() + stops[i].second);
        if (cost[i] >= 0) reachable.insert(cost[i]);
    }
    return cost.back();
}

// n stations at different positions from 1 to end - 1.
Pairs random_stations(tira::Random& random, int n, int end, int max_price) {
    std::vector<int> positions = random.permutation(end - 1, 1);
    positions.resize(n);
    std::ranges::sort(positions);
    Pairs stations;
    for (int position : positions) stations.push_back({position, number(random, 1, max_price)});
    return stations;
}
}  // namespace

TEST_CASE("task1: short roads") {
    CHECK(cheapest_trip({{20, 5}, {35, 9}, {50, 3}, {70, 2}, {75, 8}}, 40, 100) == 10);
    CHECK(cheapest_trip({}, 40, 40) == 0);
    CHECK(cheapest_trip({}, 40, 41) == -1);
    CHECK(cheapest_trip({{10, 7}}, 40, 41) == 7);
    CHECK(cheapest_trip({{10, 7}, {55, 1}}, 40, 60) == -1);
    CHECK(cheapest_trip({{10, 1}, {20, 1}, {30, 1}, {40, 4}}, 40, 80) == 4);
}

TEST_CASE("task1: random roads") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        int end = number(random, 10, 20 + round / 5);
        Pairs stations = random_stations(random, number(random, 0, 2 + round / 40), end, 9);
        int range = number(random, 3, end);
        CAPTURE(stations);
        CAPTURE(range);
        CAPTURE(end);
        REQUIRE(cheapest_trip(to_stations(stations), range, end) == cheapest_trip_slow(stations, range, end));
    }
}

TEST_CASE("task1: a long road") {
    tira::large_input("3000 stations");
    tira::Random random(11);
    for (int range : {50, 1000, 40'000}) {
        Pairs stations = random_stations(random, 3000, 100'000, 1000);
        CHECK(cheapest_trip(to_stations(stations), range, 100'000) == cheapest_trip_fast(stations, range, 100'000));
    }
}

namespace {
std::string join(const std::vector<std::string>& words) {
    std::string text;
    for (std::size_t i = 0; i < words.size(); i++) text += (i > 0 ? " " : "") + words[i];
    return text;
}

int penalty(const std::vector<std::string>& lines, int width) {
    int sum = 0;
    for (std::size_t i = 0; i + 1 < lines.size(); i++) {
        int unused = width - static_cast<int>(lines[i].size());
        sum += unused * unused;
    }
    return sum;
}

bool fits(const std::vector<std::string>& lines, int width) {
    return std::ranges::all_of(lines, [&](const std::string& line) { return static_cast<int>(line.size()) <= width; });
}

// Tries all possibilities to break the lines.
int smallest_penalty_slow(const std::vector<std::string>& words, int width) {
    int gaps = static_cast<int>(words.size()) - 1;
    int best = -1;
    for (int mask = 0; mask < (1 << gaps); mask++) {
        std::vector<std::string> lines = {words[0]};
        for (int i = 0; i < gaps; i++) {
            if ((mask >> i) & 1) lines.push_back(words[i + 1]);
            else lines.back() += " " + words[i + 1];
        }
        if (fits(lines, width) && (best == -1 || penalty(lines, width) < best)) best = penalty(lines, width);
    }
    return best;
}

// The smallest penalty for the first i words, if all of these lines count.
int smallest_penalty(const std::vector<std::string>& words, int width) {
    int n = static_cast<int>(words.size());
    std::vector<int> start = {0};  // the position of each word in the text without line breaks
    for (const std::string& word : words) start.push_back(start.back() + static_cast<int>(word.size()) + 1);
    std::vector<int> best(n + 1, -1);
    best[0] = 0;
    int result = -1;
    for (int from = 0; from < n; from++) {
        for (int to = from + 1; to <= n && start[to] - 1 - start[from] <= width; to++) {
            int unused = width - (start[to] - 1 - start[from]);
            int sum = best[from] + unused * unused;
            if (best[to] == -1 || sum < best[to]) best[to] = sum;
            if (to == n && (result == -1 || best[from] < result)) result = best[from];
        }
    }
    return result;
}

std::vector<std::string> random_words(tira::Random& random, int n, int longest) {
    std::vector<std::string> words;
    for (int i = 0; i < n; i++) words.push_back(random.text(number(random, 1, longest), "abcdefghij"));
    return words;
}
}  // namespace

TEST_CASE("task2: short texts") {
    CHECK(break_lines({"you", "do", "it", "again"}, 6) == std::vector<std::string>{"you", "do it", "again"});
    CHECK(break_lines({"hello"}, 5) == std::vector<std::string>{"hello"});
    CHECK(break_lines({"a", "b", "c"}, 5) == std::vector<std::string>{"a b c"});
    CHECK(break_lines({"aa", "bb"}, 4) == std::vector<std::string>{"aa", "bb"});
}

TEST_CASE("task2: random texts") {
    tira::Random random(2);
    for (int round = 0; round < 300; round++) {
        std::vector<std::string> words = random_words(random, number(random, 1, 2 + round / 40), 5);
        int width = number(random, 5, 12);
        CAPTURE(words);
        CAPTURE(width);
        std::vector<std::string> lines = break_lines(words, width);
        CAPTURE(lines);
        REQUIRE(join(lines) == join(words));
        REQUIRE(fits(lines, width));
        REQUIRE(penalty(lines, width) == smallest_penalty_slow(words, width));
    }
}

TEST_CASE("task2: a long text") {
    tira::large_input("5000 words");
    tira::Random random(22);
    for (int width : {20, 80, 200}) {
        std::vector<std::string> words = random_words(random, 5000, 12);
        std::vector<std::string> lines = break_lines(words, width);
        CAPTURE(width);
        CHECK(join(lines) == join(words));
        CHECK(fits(lines, width));
        CHECK(penalty(lines, width) == smallest_penalty(words, width));
    }
}

namespace {
// Builds all rows. `last` is the colour of the last brick.
long long count_walls_slow(int n, int c, int last = -1) {
    if (n == 0) return 1;
    long long count = 0;
    for (int brick = 1; brick <= std::min(n, 3); brick++) {
        for (int colour = 0; colour < c; colour++) {
            if (colour != last) count += count_walls_slow(n - brick, c, colour);
        }
    }
    return count;
}
}  // namespace

TEST_CASE("task3: short walls") {
    CHECK(count_walls(3, 2) == 8);
    CHECK(count_walls(1, 5) == 5);
    CHECK(count_walls(3, 1) == 1);
    CHECK(count_walls(4, 1) == 0);
    for (int n = 1; n <= 7; n++) {
        for (int c = 1; c <= 4; c++) {
            CAPTURE(n);
            CAPTURE(c);
            REQUIRE(count_walls(n, c) == count_walls_slow(n, c));
        }
    }
}

TEST_CASE("task3: long walls") {
    CHECK(count_walls(40, 3) == 87'538'181);
    CHECK(count_walls(2, 1'000'000) == 999'993'007);
    tira::large_input("a wall with the length 1,000,000 and 1,000,000 colours");
    CHECK(count_walls(1'000'000, 1'000'000) == 348'012'023);
}

namespace {
std::vector<Film> to_films(const Pairs& pairs) {
    std::vector<Film> films;
    for (auto [length, points] : pairs) films.push_back({length, points});
    return films;
}

// Tries all groups of films.
int best_evening_slow(const Pairs& films, int minutes) {
    int n = static_cast<int>(films.size());
    int best = 0;
    for (int mask = 1; mask < (1 << n); mask++) {
        int time = -10;
        int points = 0;
        for (int i = 0; i < n; i++) {
            if (!((mask >> i) & 1)) continue;
            time += 10 + films[i].first;
            points += films[i].second;
        }
        if (time <= minutes) best = std::max(best, points);
    }
    return best;
}

// The shortest time for each number of points.
int best_evening_by_points(const Pairs& films, int minutes) {
    constexpr int never = 1'000'000'000;
    std::vector<int> shortest(2001, never);
    shortest[0] = 0;
    for (auto [length, points] : films) {
        for (int sum = 2000; sum >= points; sum--) shortest[sum] = std::min(shortest[sum], shortest[sum - points] + length + 10);
    }
    int best = 0;
    for (int sum = 0; sum <= 2000; sum++) {
        if (shortest[sum] <= minutes + 10) best = sum;
    }
    return best;
}

Pairs random_films(tira::Random& random, int n, int shortest, int longest) {
    Pairs films;
    for (int i = 0; i < n; i++) films.push_back({number(random, shortest, longest), number(random, 0, 10)});
    return films;
}
}  // namespace

TEST_CASE("task4: a few films") {
    CHECK(best_evening({{90, 6}, {120, 9}, {140, 10}, {100, 8}}, 240) == 17);
    CHECK(best_evening({}, 100) == 0);
    CHECK(best_evening({{100, 5}}, 99) == 0);
    CHECK(best_evening({{100, 5}}, 100) == 5);
    CHECK(best_evening({{100, 5}, {100, 7}}, 209) == 7);
    CHECK(best_evening({{100, 5}, {100, 7}}, 210) == 12);
    CHECK(best_evening({{100, 5}}, 1000) == 5);
}

TEST_CASE("task4: random films") {
    tira::Random random(4);
    for (int round = 0; round < 300; round++) {
        Pairs films = random_films(random, number(random, 1, 2 + round / 40), 1, 40);
        int minutes = number(random, 0, 150);
        CAPTURE(films);
        CAPTURE(minutes);
        REQUIRE(best_evening(to_films(films), minutes) == best_evening_slow(films, minutes));
    }
}

TEST_CASE("task4: many films") {
    tira::large_input("200 films and 20,000 minutes");
    tira::Random random(44);
    Pairs films = random_films(random, 200, 60, 300);
    CHECK(best_evening(to_films(films), 20'000) == best_evening_by_points(films, 20'000));
    CHECK(best_evening(to_films(films), 5'000) == best_evening_by_points(films, 5'000));
}

namespace {
std::string show(const std::vector<Box>& boxes) {
    std::string text;
    for (const Box& box : boxes) {
        text += "(" + std::to_string(box.width) + ", " + std::to_string(box.depth) + ", " + std::to_string(box.height) + ") ";
    }
    return text;
}

bool smaller(const Box& a, const Box& b) {
    return a.width < b.width && a.depth < b.depth;
}

// Tries all groups of boxes. The boxes are sorted by the area of their ground.
int highest_tower_slow(std::vector<Box> boxes) {
    std::ranges::sort(boxes, {}, [](const Box& box) { return box.width * box.depth; });
    int n = static_cast<int>(boxes.size());
    int best = 0;
    for (int mask = 1; mask < (1 << n); mask++) {
        int height = 0;
        bool possible = true;
        const Box* above = nullptr;
        for (int i = 0; i < n; i++) {
            if (!((mask >> i) & 1)) continue;
            possible = possible && (above == nullptr || smaller(*above, boxes[i]));
            above = &boxes[i];
            height += boxes[i].height;
        }
        if (possible) best = std::max(best, height);
    }
    return best;
}

// The best tower with each box at the top, from the largest ground to the smallest one.
int highest_tower_from_below(std::vector<Box> boxes) {
    std::ranges::sort(boxes, std::ranges::greater(), [](const Box& box) { return box.width * box.depth; });
    std::vector<int> height;
    int best = 0;
    for (std::size_t i = 0; i < boxes.size(); i++) {
        int below = 0;
        for (std::size_t j = 0; j < i; j++) {
            if (smaller(boxes[i], boxes[j])) below = std::max(below, height[j]);
        }
        height.push_back(below + boxes[i].height);
        best = std::max(best, height[i]);
    }
    return best;
}

std::vector<Box> random_boxes(tira::Random& random, int n, int largest) {
    std::vector<Box> boxes(n);
    for (Box& box : boxes) box = {number(random, 1, largest), number(random, 1, largest), number(random, 1, largest)};
    return boxes;
}
}  // namespace

TEST_CASE("task5: a few boxes") {
    CHECK(highest_tower({{5, 5, 2}, {4, 6, 3}, {3, 4, 4}, {2, 2, 1}}) == 8);
    CHECK(highest_tower({}) == 0);
    CHECK(highest_tower({{1, 1, 7}}) == 7);
    CHECK(highest_tower({{2, 2, 3}, {2, 2, 4}}) == 4);
    CHECK(highest_tower({{3, 3, 1}, {2, 3, 5}, {2, 2, 1}}) == 5);
    CHECK(highest_tower({{1, 9, 2}, {2, 8, 2}, {3, 7, 2}}) == 2);
}

TEST_CASE("task5: random boxes") {
    tira::Random random(5);
    for (int round = 0; round < 400; round++) {
        std::vector<Box> boxes = random_boxes(random, number(random, 1, 2 + round / 50), 4 + round / 50);
        CAPTURE(show(boxes));
        REQUIRE(highest_tower(boxes) == highest_tower_slow(boxes));
    }
}

TEST_CASE("task5: many boxes") {
    tira::large_input("3000 boxes");
    tira::Random random(55);
    std::vector<Box> boxes = random_boxes(random, 3000, 1000);
    CHECK(highest_tower(boxes) == highest_tower_from_below(boxes));
}

namespace {
int best_lead_slow(const std::vector<int>& coins, std::size_t first, std::size_t last) {
    if (first == last) return 0;
    return std::max(coins[first] - best_lead_slow(coins, first + 1, last), coins[last - 1] - best_lead_slow(coins, first, last - 1));
}

// lead[i] is the result for the row with `length` coins that begins at i.
int best_lead_by_length(const std::vector<int>& coins) {
    std::vector<int> lead(coins.size() + 1);
    for (std::size_t length = 1; length <= coins.size(); length++) {
        for (std::size_t i = 0; i + length <= coins.size(); i++) lead[i] = std::max(coins[i] - lead[i + 1], coins[i + length - 1] - lead[i]);
    }
    return lead[0];
}
}  // namespace

TEST_CASE("task6: short rows") {
    CHECK(best_lead({1, 5, 2}) == -2);
    CHECK(best_lead({}) == 0);
    CHECK(best_lead({8}) == 8);
    CHECK(best_lead({3, 7}) == 4);
    CHECK(best_lead({2, 100, 1, 1}) == 98);
    CHECK(best_lead({3, 9, 1, 2}) == 7);
}

TEST_CASE("task6: random rows") {
    tira::Random random(6);
    for (int round = 0; round < 300; round++) {
        std::vector<int> coins = random.numbers(number(random, 1, 2 + round / 30), 1, 5 + round / 10);
        CAPTURE(coins);
        REQUIRE(best_lead(coins) == best_lead_slow(coins, 0, coins.size()));
    }
}

TEST_CASE("task6: a long row") {
    tira::large_input("2000 coins");
    tira::Random random(66);
    std::vector<int> coins = random.numbers(2000, 1, 1000);
    CHECK(best_lead(coins) == best_lead_by_length(coins));
}

namespace {
using Picture = std::vector<std::vector<int>>;

// The sum of a seam, or -1 if it isn't allowed.
int seam_sum(const Picture& importance, const std::vector<int>& seam) {
    if (seam.size() != importance.size()) return -1;
    int sum = 0;
    for (std::size_t y = 0; y < seam.size(); y++) {
        if (seam[y] < 0 || seam[y] >= static_cast<int>(importance[y].size())) return -1;
        if (y > 0 && std::abs(seam[y] - seam[y - 1]) > 1) return -1;
        sum += importance[y][seam[y]];
    }
    return sum;
}

int best_sum_slow(const Picture& importance, std::size_t y, int x) {
    if (y == importance.size()) return 0;
    int best = 1'000'000'000;
    for (int next = std::max(0, x - 1); next <= x + 1 && next < static_cast<int>(importance[y].size()); next++) {
        best = std::min(best, importance[y][next] + best_sum_slow(importance, y + 1, next));
    }
    return best;
}

int best_sum_slow(const Picture& importance) {
    int best = 1'000'000'000;
    for (std::size_t x = 0; x < importance[0].size(); x++) {
        best = std::min(best, importance[0][x] + best_sum_slow(importance, 1, static_cast<int>(x)));
    }
    return best;
}

// The smallest sums of the seams from the top to each pixel of a row.
int best_sum(const Picture& importance) {
    std::vector<int> sums = importance[0];
    int width = static_cast<int>(sums.size());
    for (std::size_t y = 1; y < importance.size(); y++) {
        std::vector<int> next = importance[y];
        for (int x = 0; x < width; x++) {
            next[x] += *std::min_element(sums.begin() + std::max(0, x - 1), sums.begin() + std::min(width, x + 2));
        }
        sums = next;
    }
    return *std::ranges::min_element(sums);
}

Picture random_picture(tira::Random& random, int height, int width, int most) {
    Picture picture;
    for (int y = 0; y < height; y++) picture.push_back(random.numbers(width, 0, most));
    return picture;
}
}  // namespace

TEST_CASE("task7: small pictures") {
    CHECK(best_seam({{5, 1, 9}, {1, 6, 4}, {7, 3, 1}}) == std::vector<int>{1, 0, 1});
    CHECK(best_seam({{7}}) == std::vector<int>{0});
    CHECK(best_seam({{7}, {8}, {9}}) == std::vector<int>{0, 0, 0});
    CHECK(best_seam({{4, 3, 2, 5}}) == std::vector<int>{2});
    // The first pixel with the number 0 leads to larger numbers.
    CHECK(best_seam({{0, 5, 1}, {9, 9, 1}, {9, 9, 1}}) == std::vector<int>{2, 2, 2});
}

TEST_CASE("task7: random pictures") {
    tira::Random random(7);
    for (int round = 0; round < 300; round++) {
        Picture importance = random_picture(random, number(random, 1, 2 + round / 50), number(random, 1, 3 + round / 50), 9);
        CAPTURE(importance);
        std::vector<int> seam = best_seam(importance);
        CAPTURE(seam);
        REQUIRE(seam_sum(importance, seam) == best_sum_slow(importance));
    }
}

TEST_CASE("task7: a large picture") {
    tira::large_input("a picture with 1000 rows and 1000 columns");
    tira::Random random(77);
    Picture importance = random_picture(random, 1000, 1000, 1000);
    CHECK(seam_sum(importance, best_seam(importance)) == best_sum(importance));
}

namespace {
using Table = std::vector<std::vector<int>>;

int fastest_round_slow(const Table& minutes) {
    std::vector<int> order;
    for (int i = 1; i < static_cast<int>(minutes.size()); i++) order.push_back(i);
    int best = 1'000'000'000;
    do {
        int time = 0;
        int last = 0;
        for (int place : order) {
            time += minutes[last][place];
            last = place;
        }
        best = std::min(best, time + minutes[last][0]);
    } while (std::ranges::next_permutation(order).found);
    return best;
}

// The fastest way from `first` through all places in `rest` and back to the place 0.
int fastest_round_backwards(const Table& minutes) {
    int n = static_cast<int>(minutes.size());
    std::size_t masks = std::size_t{1} << n;
    std::vector<int> time(masks * static_cast<std::size_t>(n), 1'000'000'000);
    auto at = [&](std::size_t rest, int first) -> int& {
        return time[rest * static_cast<std::size_t>(n) + static_cast<std::size_t>(first)];
    };
    for (int first = 0; first < n; first++) at(0, first) = minutes[first][0];
    for (std::size_t rest = 2; rest < masks; rest += 2) {
        for (int first = 0; first < n; first++) {
            if ((rest >> first) & 1) continue;
            for (int next = 1; next < n; next++) {
                if ((rest >> next) & 1) {
                    at(rest, first) = std::min(at(rest, first), minutes[first][next] + at(rest ^ (std::size_t{1} << next), next));
                }
            }
        }
    }
    return at(masks - 2, 0);
}

Table random_table(tira::Random& random, int n, int most) {
    Table minutes;
    for (int a = 0; a < n; a++) {
        minutes.push_back(random.numbers(n, 1, most));
        minutes[a][a] = 0;
    }
    return minutes;
}
}  // namespace

TEST_CASE("task8: short rounds") {
    CHECK(fastest_round({{0, 3}, {4, 0}}) == 7);
    CHECK(fastest_round({{0, 1, 9}, {9, 0, 1}, {1, 9, 0}}) == 3);
    CHECK(fastest_round({{0, 9, 1}, {1, 0, 9}, {9, 1, 0}}) == 3);
    CHECK(fastest_round({{0, 1, 5, 5}, {5, 0, 1, 5}, {5, 5, 0, 1}, {9, 5, 5, 0}}) == 12);
}

TEST_CASE("task8: random rounds") {
    tira::Random random(8);
    for (int round = 0; round < 200; round++) {
        Table minutes = random_table(random, number(random, 2, 3 + round / 40), 10 + round / 4);
        CAPTURE(minutes);
        REQUIRE(fastest_round(minutes) == fastest_round_slow(minutes));
    }
}

TEST_CASE("task8: 16 places") {
    tira::large_input("16 places");
    tira::Random random(88);
    Table minutes = random_table(random, 16, 1000);
    CHECK(fastest_round(minutes) == fastest_round_backwards(minutes));
}
