// The tests of week 13. To run the tests of one task: ./w13_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <map>
#include <numeric>
#include <optional>
#include <set>
#include <string>
#include <utility>
#include <vector>

using namespace w13;

namespace {

using Edges = std::vector<std::pair<int, int>>;

int number(tira::Random& random, int low, int high) {
    return static_cast<int>(random.number(low, high));
}

// About m different edges between n nodes, in a random order.
Edges random_edges(tira::Random& random, int n, int m) {
    std::set<std::pair<int, int>> edges;
    for (int i = 0; i < m; i++) {
        int a = number(random, 0, n - 1);
        int b = number(random, 0, n - 1);
        if (a != b) {
            edges.insert({a, b});
        }
    }
    Edges list(edges.begin(), edges.end());
    random.shuffle(list);
    return list;
}

// reach[a][b] tells whether there's a way from a to b. It's a slow method for small graphs.
std::vector<std::vector<bool>> reach_table(int n, const Edges& edges) {
    std::vector<std::vector<bool>> reach(static_cast<std::size_t>(n), std::vector<bool>(static_cast<std::size_t>(n)));
    for (int a = 0; a < n; a++) reach[a][a] = true;
    for (auto [a, b] : edges) reach[a][b] = true;
    for (int middle = 0; middle < n; middle++) {
        for (int a = 0; a < n; a++) {
            for (int b = 0; b < n; b++) {
                if (reach[a][middle] && reach[middle][b]) reach[a][b] = true;
            }
        }
    }
    return reach;
}

const Edges figure = {{0, 1}, {0, 3}, {1, 0}, {1, 4}, {2, 1}, {2, 6}, {4, 3}, {5, 2}, {5, 4}, {6, 5}};

}  // namespace

TEST_CASE("task1: a few rooms") {
    Graph rooms(5, {{0, 1}, {1, 3}, {1, 4}, {2, 0}, {3, 0}, {3, 4}});
    CHECK(traps(rooms, {0}) == std::vector<int>{4});
    CHECK(traps(rooms, {4}) == std::vector<int>{});
    CHECK(traps(rooms, {2}) == std::vector<int>{0, 1, 3, 4});
    CHECK(traps(rooms, {2, 4}) == std::vector<int>{});
    CHECK(traps(rooms, {}) == std::vector<int>{0, 1, 2, 3, 4});
    CHECK(traps(Graph(1, {}), {0}) == std::vector<int>{});
    CHECK(traps(Graph(2, {{0, 1}}), {0}) == std::vector<int>{1});
}

TEST_CASE("task1: random rooms") {
    tira::Random random(1);
    for (int round = 0; round < 600; round++) {
        int n = 1 + round / 40;
        Edges edges = random_edges(random, n, number(random, 0, 2 * n));
        std::vector<int> exits = random.permutation(n);
        exits.resize(static_cast<std::size_t>(number(random, 0, (n + 2) / 3)));
        auto reach = reach_table(n, edges);
        std::vector<int> result;
        for (int room = 0; room < n; room++) {
            if (std::none_of(exits.begin(), exits.end(), [&](int exit) { return reach[room][exit]; })) {
                result.push_back(room);
            }
        }
        CAPTURE(n);
        CAPTURE(edges);
        CAPTURE(exits);
        REQUIRE(traps(Graph(n, edges), exits) == result);
    }
}

TEST_CASE("task1: many rooms") {
    tira::large_input("200,000 rooms, and half of them are one long way to the only exit");
    const int n = 200'000;
    Edges edges;
    std::vector<int> result;
    for (int room = 0; room + 1 < n / 2; room++) {
        edges.push_back({room, room + 1});
    }
    // The other rooms are a circle. We can fall into it from the way to the exit, but there's no way back.
    for (int room = n / 2; room < n; room++) {
        edges.push_back({room, room + 1 < n ? room + 1 : n / 2});
        edges.push_back({room - n / 2, room});
        result.push_back(room);
    }
    CHECK((traps(Graph(n, edges), {n / 2 - 1}) == result));
}

TEST_CASE("task2: a few people") {
    CHECK(after_dance({1, 2, 0, 4, 3}, 0) == std::vector<int>{0, 1, 2, 3, 4});
    CHECK(after_dance({1, 2, 0, 4, 3}, 1) == std::vector<int>{2, 0, 1, 4, 3});
    CHECK(after_dance({1, 2, 0, 4, 3}, 2) == std::vector<int>{1, 2, 0, 3, 4});
    CHECK(after_dance({1, 2, 0, 4, 3}, 3) == std::vector<int>{0, 1, 2, 4, 3});
    CHECK(after_dance({1, 2, 0, 4, 3}, 6) == std::vector<int>{0, 1, 2, 3, 4});
    CHECK(after_dance({0}, 1'000'000'000'000'000'000) == std::vector<int>{0});
    CHECK(after_dance({0, 1, 2}, 7) == std::vector<int>{0, 1, 2});
}

TEST_CASE("task2: random dances") {
    tira::Random random(2);
    for (int round = 0; round < 600; round++) {
        int n = 1 + round / 30;
        std::vector<int> next = random.permutation(n);
        int beats = number(random, 0, round / 2);
        std::vector<int> people(static_cast<std::size_t>(n));
        std::iota(people.begin(), people.end(), 0);
        for (int beat = 0; beat < beats; beat++) {
            std::vector<int> after(people.size());
            for (int place = 0; place < n; place++) after[next[place]] = people[place];
            people = after;
        }
        CAPTURE(next);
        CAPTURE(beats);
        REQUIRE(after_dance(next, beats) == people);
    }
}

TEST_CASE("task2: a large dance") {
    tira::large_input("1,000,000 people in one large circle, and then in small ones");
    const int n = 1'000'000;
    const long long beats = 999'999'999'999'999'937;
    std::vector<int> next(n);
    std::vector<int> result(n);
    for (int i = 0; i < n; i++) {
        next[i] = (i + 7) % n;
        result[(i + 7 * (beats % n)) % n] = i;
    }
    CHECK((after_dance(next, beats) == result));
    // Circles with 10 people.
    for (int i = 0; i < n; i++) {
        next[i] = i / 10 * 10 + (i + 3) % 10;
        result[i / 10 * 10 + (i + 3 * (beats % 10)) % 10] = i;
    }
    CHECK((after_dance(next, beats) == result));
}

TEST_CASE("task3: a few photos") {
    CHECK(results(4, {{2, 0, 3}, {1, 3}, {0, 1}}) == std::vector<int>{2, 0, 1, 3});
    CHECK(results(4, {{2, 0, 3}, {1, 3}}) == std::vector<int>{});
    CHECK(results(4, {{2, 0, 1, 3}}) == std::vector<int>{2, 0, 1, 3});
    CHECK(results(2, {{0, 1}, {1, 0}}) == std::vector<int>{});
    CHECK(results(3, {{0, 1}, {1, 2}, {2, 0}}) == std::vector<int>{});
    CHECK(results(3, {{0, 1, 2}, {0, 2}, {1}}) == std::vector<int>{0, 1, 2});
    CHECK(results(1, {}) == std::vector<int>{0});
    CHECK(results(2, {}) == std::vector<int>{});
    // The runners 1 and 2 contradict each other, although it's clear who's the first and who's the last.
    CHECK(results(4, {{0, 1, 2, 3}, {0, 2, 1, 3}}) == std::vector<int>{});
}

TEST_CASE("task3: random photos") {
    tira::Random random(3);
    int clear = 0;
    for (int round = 0; round < 800; round++) {
        int n = 1 + round / 160;
        std::vector<int> truth = random.permutation(n);
        std::vector<std::vector<int>> photos;
        for (int count = number(random, 0, 2 * n); count > 0; count--) {
            std::vector<int> photo;
            for (int runner : truth) {
                if (random.number(0, 2) > 0) photo.push_back(runner);
            }
            if (random.number(0, 9) == 0) random.shuffle(photo);
            photos.push_back(photo);
        }
        // Try all possible results.
        std::vector<int> order(static_cast<std::size_t>(n));
        std::iota(order.begin(), order.end(), 0);
        std::vector<int> result;
        int count = 0;
        do {
            std::vector<int> place(order.size());
            for (int i = 0; i < n; i++) place[order[i]] = i;
            bool fits = std::all_of(photos.begin(), photos.end(), [&](const std::vector<int>& photo) {
                return std::is_sorted(photo.begin(), photo.end(), [&](int a, int b) { return place[a] < place[b]; });
            });
            if (fits) {
                count++;
                result = order;
            }
        } while (std::next_permutation(order.begin(), order.end()));
        if (count != 1) result.clear();
        clear += count == 1;
        CAPTURE(n);
        CAPTURE(photos);
        REQUIRE(results(n, photos) == result);
    }
    CHECK(clear > 100);
}

TEST_CASE("task3: one photo with all runners") {
    // If your code uses all pairs of runners in a photo, there are far too many of them.
    tira::Random random(10);
    std::vector<int> small = random.permutation(2000);
    std::vector<int> result;
    tira::Memory memory = tira::memory_of([&] { result = results(2000, {small}); });
    CHECK((result == small));
    REQUIRE(memory.peak <= 1'000'000);

    tira::large_input("200,000 runners, and one photo with all of them");
    std::vector<int> large = random.permutation(200'000);
    CHECK((results(200'000, {large}) == large));
}

TEST_CASE("task3: a large race") {
    tira::large_input("200,000 runners and photos with 500,000 runners in total");
    const int n = 200'000;
    tira::Random random(4);
    std::vector<int> truth = random.permutation(n);
    std::vector<std::vector<int>> photos;
    // Photos of six runners who are next to each other, so each pair of neighbours is in at least one photo.
    for (int i = 0; i + 5 < n; i += 5) {
        photos.push_back({truth.begin() + i, truth.begin() + i + 6});
    }
    photos.push_back({truth.end() - 6, truth.end()});
    // And photos of two runners who can be far away from each other.
    for (int i = 0; i < 130'000; i++) {
        auto [first, last] = std::minmax({number(random, 0, n - 1), number(random, 0, n - 1)});
        if (first < last) photos.push_back({truth[first], truth[last]});
    }
    random.shuffle(photos);
    CHECK((results(n, photos) == truth));
    // Now somebody says that the last runner was faster than the one in the middle.
    photos.push_back({truth[n - 1], truth[n / 2]});
    CHECK(results(n, photos) == std::vector<int>{});
}

namespace {
using Values = std::vector<std::optional<long long>>;

// Goes through all cells again and again, until nothing changes any more.
Values calculate_slow(const std::vector<Cell>& cells) {
    Values values(cells.size());
    for (bool changed = true; changed;) {
        changed = false;
        for (std::size_t i = 0; i < cells.size(); i++) {
            const std::vector<int>& list = cells[i].cells;
            if (values[i] || !std::all_of(list.begin(), list.end(), [&](int cell) { return values[cell].has_value(); })) continue;
            values[i] = cells[i].number;
            for (int cell : list) *values[i] += *values[cell];
            changed = true;
        }
    }
    return values;
}

// The values as a text. A cell without a value is shown as "-".
std::string to_text(const Values& values) {
    std::string text;
    for (const auto& value : values) text += (value ? std::to_string(*value) : "-") + " ";
    return text;
}
}  // namespace

TEST_CASE("task4: a few cells") {
    CHECK(to_text(calculate({{5}, {7}, {0, {0, 1}}, {10, {2, 2}}})) == "5 7 12 34 ");
    CHECK(to_text(calculate({{1, {1}}, {2, {2}}, {3}})) == "6 5 3 ");
    CHECK(to_text(calculate({{1, {0}}, {2}})) == "- 2 ");
    // The cells 0 and 1 need each other, 2 uses one of them, and 3 is used by them.
    CHECK(to_text(calculate({{1, {1, 3}}, {1, {0}}, {1, {0}}, {4}, {1, {3}}})) == "- - - 4 5 ");
    CHECK(to_text(calculate({{0}, {0, {0}}})) == "0 0 ");
}

TEST_CASE("task4: random cells") {
    tira::Random random(5);
    for (int round = 0; round < 1000; round++) {
        int n = 1 + round / 60;
        std::vector<Cell> cells;
        std::vector<std::vector<int>> lists;
        std::vector<int> order = random.permutation(n);
        for (int i = 0; i < n; i++) {
            Cell cell = {random.number(0, 9)};
            for (int count = number(random, 0, 3); count > 0; count--) {
                // Most cells only use cells that come earlier in a random order, so there are few cycles.
                int other = number(random, 0, n - 1);
                if (order[other] < order[i] || random.number(0, 15) == 0) cell.cells.push_back(other);
            }
            cells.push_back(cell);
            lists.push_back(cell.cells);
        }
        CAPTURE(lists);
        REQUIRE(to_text(calculate(cells)) == to_text(calculate_slow(cells)));
    }
}

TEST_CASE("task4: a cell that is used very often") {
    // Each cell uses the one before it twice, so the last value is 2^59. If your code calculates the value of a
    // cell each time when it's needed, this takes forever.
    tira::large_input("60 cells, and each of them uses the one before it twice");
    std::vector<Cell> cells = {{1}};
    for (int i = 1; i < 60; i++) cells.push_back({0, {i - 1, i - 1}});
    Values values = calculate(cells);
    REQUIRE(values.size() == 60);
    CHECK(values[59] == 1LL << 59);
}

TEST_CASE("task4: many cells") {
    tira::large_input("200,000 cells that form one long chain, and then 200,000 cells with a large circle");
    const int n = 200'000;
    std::vector<Cell> cells;
    Values result;
    for (int i = 0; i < n; i++) {
        cells.push_back({1, {}});
        if (i + 1 < n) cells[i].cells = {i + 1};
        result.push_back(n - i);
    }
    CHECK((calculate(cells) == result));
    // The cell n / 2 needs the cell 0, so there's a circle with the first half and one more cell.
    cells[n / 2].cells = {0};
    for (int i = 0; i <= n / 2; i++) result[i] = std::nullopt;
    CHECK((calculate(cells) == result));
}

namespace {
// The number of days from the beginning of a job to the end of the renovation, if nothing has to wait.
int days_to_the_end(const std::vector<Job>& jobs, int job) {
    int longest = 0;
    for (std::size_t other = 0; other < jobs.size(); other++) {
        if (std::count(jobs[other].needs.begin(), jobs[other].needs.end(), job) > 0) {
            longest = std::max(longest, days_to_the_end(jobs, static_cast<int>(other)));
        }
    }
    return longest + jobs[job].days;
}
}  // namespace

TEST_CASE("task5: a few jobs") {
    CHECK(latest_starts({{3}, {2, {0}}, {5, {0}}, {1, {1, 2}}}) == std::vector<int>{0, 6, 3, 8});
    CHECK(latest_starts({{4}}) == std::vector<int>{0});
    CHECK(latest_starts({{4}, {1}, {2}}) == std::vector<int>{0, 3, 2});
    CHECK(latest_starts({{1, {1}}, {1, {2}}, {1}}) == std::vector<int>{2, 1, 0});
    CHECK(latest_starts({{2}, {3, {0}}, {9}, {1, {1}}}) == std::vector<int>{3, 5, 0, 8});
}

TEST_CASE("task5: random renovations") {
    tira::Random random(6);
    for (int round = 0; round < 600; round++) {
        int n = 1 + round / 60;
        std::vector<int> order = random.permutation(n);
        std::vector<Job> jobs;
        std::vector<std::pair<int, std::vector<int>>> input;
        for (int i = 0; i < n; i++) {
            Job job = {number(random, 1, 9)};
            for (int other = 0; other < n; other++) {
                if (order[other] < order[i] && random.number(0, 2) == 0) job.needs.push_back(other);
            }
            jobs.push_back(job);
            input.push_back({job.days, job.needs});
        }
        std::vector<int> days;
        for (int i = 0; i < n; i++) days.push_back(days_to_the_end(jobs, i));
        int end = *std::max_element(days.begin(), days.end());
        std::vector<int> result;
        for (int i = 0; i < n; i++) result.push_back(end - days[i]);
        CAPTURE(input);
        REQUIRE(latest_starts(jobs) == result);
    }
}

TEST_CASE("task5: a large renovation") {
    tira::large_input("200,000 jobs, and the longest chain has 100,000 of them");
    const int n = 100'000;
    // The jobs 0 to n - 1 are a chain, and each of them takes 3 days. The job n + i takes 1 day. It needs the
    // job i, and the job i + 2 needs it.
    std::vector<Job> jobs(2 * n);
    std::vector<int> result(2 * n);
    for (int i = 0; i < n; i++) {
        jobs[i].days = 3;
        if (i > 0) jobs[i].needs.push_back(i - 1);
        if (i > 1) jobs[i].needs.push_back(n + i - 2);
        jobs[n + i] = {1, {i}};
        result[i] = 3 * i;
        // The job i + 2 begins on the day 3i + 6. The last two of the small jobs only have to be ready at the end,
        // and this is after 3n + 1 days.
        result[n + i] = i + 2 < n ? 3 * i + 5 : 3 * n;
    }
    CHECK((latest_starts(jobs) == result));
}

namespace {
int run_from(const std::vector<std::vector<int>>& heights, int y, int x) {
    int longest = 0;
    for (auto [dy, dx] : {std::pair(-1, 0), std::pair(1, 0), std::pair(0, -1), std::pair(0, 1)}) {
        int ny = y + dy;
        int nx = x + dx;
        if (ny < 0 || ny >= static_cast<int>(heights.size()) || nx < 0 || nx >= static_cast<int>(heights[0].size())) continue;
        if (heights[ny][nx] < heights[y][x]) longest = std::max(longest, run_from(heights, ny, nx));
    }
    return longest + 1;
}
}  // namespace

TEST_CASE("task6: small mountains") {
    CHECK(longest_run({{9, 6, 5}, {4, 2, 3}, {4, 4, 1}}) == 5);
    CHECK(longest_run({{7}}) == 1);
    CHECK(longest_run({{3, 3}, {3, 3}}) == 1);
    CHECK(longest_run({{1, 2, 3, 4, 5}}) == 5);
    CHECK(longest_run({{1}, {2}, {1}}) == 2);
    CHECK(longest_run({{1, 2, 3}, {8, 9, 4}, {7, 6, 5}}) == 9);
}

TEST_CASE("task6: random mountains") {
    tira::Random random(7);
    for (int round = 0; round < 500; round++) {
        int height = number(random, 1, 2 + round / 100);
        int width = number(random, 1, 2 + round / 100);
        std::vector<std::vector<int>> heights;
        for (int y = 0; y < height; y++) heights.push_back(random.numbers(static_cast<std::size_t>(width), 0, 2 + round / 20));
        int result = 0;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) result = std::max(result, run_from(heights, y, x));
        }
        CAPTURE(heights);
        REQUIRE(longest_run(heights) == result);
    }
}

TEST_CASE("task6: large mountains") {
    tira::large_input("a map with 500 rows and 500 columns, and a run with more than 100,000 squares");
    // The run goes through every second row. The rows between them are high walls, and each wall has one gap.
    std::vector<std::vector<int>> heights(500, std::vector<int>(500, 1'000'000));
    int height = 200'000;
    for (int y = 0; y < 500; y += 2) {
        for (int i = 0; i < 500; i++) heights[y][y % 4 == 0 ? i : 499 - i] = height--;
        if (y + 2 < 500) heights[y + 1][y % 4 == 0 ? 499 : 0] = height--;
    }
    // The longest run begins on a wall. Then it goes through 250 rows and 249 gaps.
    CHECK(longest_run(heights) == 1 + 250 * 500 + 249);
    // An even slope. If your code goes along all runs, this takes forever.
    for (int y = 0; y < 500; y++) {
        for (int x = 0; x < 500; x++) heights[y][x] = y + x;
    }
    CHECK(longest_run(heights) == 999);
}

TEST_CASE("task7: a few people") {
    CHECK(fewest_people(Graph(7, figure)) == 1);
    CHECK(fewest_people(Graph(1, {})) == 1);
    CHECK(fewest_people(Graph(3, {})) == 3);
    CHECK(fewest_people(Graph(3, {{0, 1}, {1, 2}})) == 1);
    CHECK(fewest_people(Graph(3, {{0, 2}, {1, 2}})) == 2);
    CHECK(fewest_people(Graph(4, {{0, 1}, {1, 0}, {2, 3}, {3, 2}})) == 2);
    CHECK(fewest_people(Graph(4, {{0, 1}, {1, 0}, {2, 3}, {3, 2}, {1, 2}})) == 1);
    CHECK(fewest_people(Graph(6, {{0, 1}, {1, 2}, {2, 0}, {3, 2}, {4, 3}, {3, 4}, {5, 0}})) == 2);
}

TEST_CASE("task7: random companies") {
    tira::Random random(8);
    for (int round = 0; round < 500; round++) {
        int n = 1 + round / 60;
        Edges edges = random_edges(random, n, number(random, 0, 2 * n));
        auto reach = reach_table(n, edges);
        // Try all groups of people.
        int result = n;
        for (int group = 0; group < (1 << n); group++) {
            bool everybody = true;
            int size = 0;
            for (int a = 0; a < n; a++) size += (group >> a) & 1;
            for (int b = 0; b < n; b++) {
                bool hears = false;
                for (int a = 0; a < n; a++) hears = hears || (((group >> a) & 1) == 1 && reach[a][b]);
                everybody = everybody && hears;
            }
            if (everybody) result = std::min(result, size);
        }
        CAPTURE(n);
        CAPTURE(edges);
        REQUIRE(fewest_people(Graph(n, edges)) == result);
    }
}

TEST_CASE("task7: a large company") {
    tira::large_input("200,000 people in one long chain, and then in many small groups");
    const int n = 200'000;
    Edges edges;
    for (int i = 0; i + 1 < n; i++) edges.push_back({i + 1, i});
    CHECK(fewest_people(Graph(n, edges)) == 1);
    // Groups of 4 people who send their messages round in a circle. Each group with an even number also sends
    // them to the group after it, so we only have to tell the news to one person in each of these groups.
    edges.clear();
    for (int i = 0; i < n; i++) {
        edges.push_back({i, i % 4 == 3 ? i - 3 : i + 1});
        if (i / 4 % 2 == 0) edges.push_back({i, i + 4});
    }
    CHECK(fewest_people(Graph(n, edges)) == n / 8);
}

namespace {
// Goes through all pairs of a crossing and the set of crossings where we've been.
long long most_coins_slow(int n, const Edges& edges, const std::vector<int>& coins) {
    std::set<std::pair<int, int>> seen;
    std::vector<std::pair<int, int>> stack;
    for (int a = 0; a < n; a++) stack.push_back({a, 1 << a});
    long long best = 0;
    while (!stack.empty()) {
        auto [node, set] = stack.back();
        stack.pop_back();
        if (!seen.insert({node, set}).second) continue;
        long long sum = 0;
        for (int a = 0; a < n; a++) sum += ((set >> a) & 1) * coins[a];
        best = std::max(best, sum);
        for (auto [a, b] : edges) {
            if (a == node) stack.push_back({b, set | (1 << b)});
        }
    }
    return best;
}
}  // namespace

TEST_CASE("task8: a few crossings") {
    CHECK(most_coins(Graph(7, figure), {1, 2, 3, 4, 5, 6, 7}) == 28);
    CHECK(most_coins(Graph(1, {}), {9}) == 9);
    CHECK(most_coins(Graph(3, {}), {4, 9, 1}) == 9);
    CHECK(most_coins(Graph(3, {{0, 1}, {0, 2}}), {4, 9, 1}) == 13);
    CHECK(most_coins(Graph(3, {{0, 1}, {1, 0}, {0, 2}}), {4, 9, 1}) == 14);
    // 1,000,000,000 coins on each of the four crossings.
    CHECK(most_coins(Graph(4, {{0, 1}, {1, 2}, {2, 3}}), {1'000'000'000, 1'000'000'000, 1'000'000'000, 1'000'000'000}) == 4'000'000'000);
}

TEST_CASE("task8: random towns") {
    tira::Random random(9);
    for (int round = 0; round < 600; round++) {
        int n = 1 + round / 80;
        Edges edges = random_edges(random, n, number(random, 0, 2 * n));
        std::vector<int> coins = random.numbers(static_cast<std::size_t>(n), 0, 9);
        CAPTURE(n);
        CAPTURE(edges);
        CAPTURE(coins);
        REQUIRE(most_coins(Graph(n, edges), coins) == most_coins_slow(n, edges, coins));
    }
}

TEST_CASE("task8: a large town") {
    tira::large_input("200,000 crossings in one long street, and then in 1000 circles");
    const int n = 200'000;
    Edges edges;
    for (int i = 0; i + 1 < n; i++) edges.push_back({i, i + 1});
    CHECK(most_coins(Graph(n, edges), std::vector<int>(n, 1'000'000'000)) == 200'000'000'000'000);
    // Circles with 200 crossings, and a street from each circle to the two after it. We can visit all of them.
    edges.clear();
    std::vector<int> coins(n);
    for (int i = 0; i < n; i++) {
        coins[i] = i % 1000;
        edges.push_back({i, i % 200 == 199 ? i - 199 : i + 1});
        if (i % 200 == 50 && i + 400 < n) {
            edges.push_back({i, i + 200});
            edges.push_back({i, i + 400});
        }
    }
    // The last circle isn't connected with the one before it, so we can only come to one of the two at the end.
    long long all = 200LL * (999 * 1000 / 2);
    long long before = 200 * 600 + 199 * 200 / 2;  // the circle before the last one, with 600 to 799 coins
    CHECK(most_coins(Graph(n, edges), coins) == all - before);
}
