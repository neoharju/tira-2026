// The tests of week 8. To run the tests of one task: ./w08_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong. A graph is shown as the number of its nodes
// and the list of its edges.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <cstdlib>
#include <functional>
#include <numeric>
#include <set>
#include <string>
#include <utility>
#include <vector>

using namespace w08;

namespace {

using Edges = std::vector<std::pair<int, int>>;

// The first graph of the chapter.
const Edges example_edges = {{0, 1}, {0, 2}, {0, 3}, {1, 3}, {1, 4}, {2, 3}, {3, 4}};

// Each pair of nodes gets an edge with a chance of `percent`.
Edges random_edges(tira::Random& random, int n, int percent) {
    Edges edges;
    for (int a = 0; a < n; a++) {
        for (int b = a + 1; b < n; b++) {
            if (random.number(1, 100) <= percent) edges.push_back(random.number(0, 1) ? std::pair{a, b} : std::pair{b, a});
        }
    }
    random.shuffle(edges);
    return edges;
}

// A long chain through the nodes in the order of the list.
Edges chain(const std::vector<int>& nodes) {
    Edges edges;
    for (std::size_t i = 1; i < nodes.size(); i++) edges.push_back({nodes[i - 1], nodes[i]});
    return edges;
}

// The distances between all pairs of nodes, or `none` if there's no path.
constexpr int none = 1'000'000;
std::vector<std::vector<int>> all_distances(int n, const Edges& edges) {
    std::vector<std::vector<int>> distance(n, std::vector<int>(n, none));
    for (int a = 0; a < n; a++) distance[a][a] = 0;
    for (auto [a, b] : edges) distance[a][b] = distance[b][a] = 1;
    for (int c = 0; c < n; c++) {
        for (int a = 0; a < n; a++) {
            for (int b = 0; b < n; b++) distance[a][b] = std::min(distance[a][b], distance[a][c] + distance[c][b]);
        }
    }
    return distance;
}

std::string lines(const std::vector<std::string>& map) {
    std::string text;
    for (const std::string& row : map) text += "\n" + row;
    return text;
}

}  // namespace

TEST_CASE("task1: small networks") {
    Graph graph(5, example_edges);
    CHECK(suggest(graph, 0) == 4);
    CHECK(suggest(graph, 1) == 2);
    CHECK(suggest(graph, 2) == 1);
    CHECK(suggest(graph, 3) == -1);
    CHECK(suggest(graph, 4) == 0);
    CHECK(suggest(Graph(3, {}), 1) == -1);
    CHECK(suggest(Graph(4, {{0, 1}, {2, 3}}), 0) == -1);
    // Both 3 and 4 have one friend in common with 0.
    CHECK(suggest(Graph(5, {{0, 1}, {0, 2}, {2, 3}, {1, 4}}), 0) == 3);
}

TEST_CASE("task1: random networks") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        int n = static_cast<int>(random.number(1, 3 + round / 25));
        Edges edges = random_edges(random, n, 20 + round % 50);
        std::vector<std::vector<bool>> friends(n, std::vector<bool>(n));
        for (auto [a, b] : edges) friends[a][b] = friends[b][a] = true;
        Graph graph(n, edges);
        CAPTURE(n);
        CAPTURE(edges);
        for (int person = 0; person < n; person++) {
            int want = -1, most = 0;
            for (int other = 0; other < n; other++) {
                int common = 0;
                for (int c = 0; c < n; c++) common += friends[person][c] && friends[other][c];
                if (other != person && !friends[person][other] && common > most) {
                    want = other;
                    most = common;
                }
            }
            CAPTURE(person);
            REQUIRE(suggest(graph, person) == want);
        }
    }
}

TEST_CASE("task1: a large network") {
    tira::large_input("40,000 people with 10 friends each");
    const int n = 40'000;
    tira::Random random(2);
    // The people sit in a circle, and everybody knows the five people on each side.
    std::vector<int> person = random.permutation(n);
    Edges edges;
    for (int i = 0; i < n; i++) {
        for (int d = 1; d <= 5; d++) edges.push_back({person[i], person[(i + d) % n]});
    }
    Graph graph(n, edges);
    int wrong = 0;
    for (int i = 0; i < n; i++) wrong += suggest(graph, person[i]) != std::min(person[(i + 6) % n], person[(i + n - 6) % n]);
    CHECK(wrong == 0);
}

TEST_CASE("task2: small networks") {
    Graph graph(5, example_edges);
    CHECK(who_knows(graph, 0, {1, 3}) == std::vector{0, 1, 2, 3});
    CHECK(who_knows(graph, 0, {}) == std::vector{0, 1, 2, 3, 4});
    CHECK(who_knows(graph, 4, {1, 3}) == std::vector{1, 3, 4});
    CHECK(who_knows(Graph(4, {{0, 1}, {2, 3}}), 2, {}) == std::vector{2, 3});
    CHECK(who_knows(Graph(4, {{0, 1}, {2, 3}}), 2, {0, 3}) == std::vector{2, 3});
    CHECK(who_knows(Graph(1, {}), 0, {}) == std::vector{0});
}

TEST_CASE("task2: random networks") {
    tira::Random random(3);
    for (int round = 0; round < 400; round++) {
        int n = static_cast<int>(random.number(1, 3 + round / 30));
        Edges edges = random_edges(random, n, 15 + round % 40);
        int start = static_cast<int>(random.number(0, n - 1));
        std::vector<int> silent;
        for (int person = 0; person < n; person++) {
            if (person != start && random.number(0, 2) == 0) silent.push_back(person);
        }
        random.shuffle(silent);
        // Everybody tells it again and again, until nobody new hears it.
        std::set<int> knows = {start};
        for (std::size_t before = 0; before < knows.size();) {
            before = knows.size();
            for (auto [a, b] : edges) {
                if (knows.contains(a) && !std::ranges::contains(silent, a)) knows.insert(b);
                if (knows.contains(b) && !std::ranges::contains(silent, b)) knows.insert(a);
            }
        }
        CAPTURE(n);
        CAPTURE(edges);
        CAPTURE(start);
        CAPTURE(silent);
        REQUIRE(who_knows(Graph(n, edges), start, silent) == std::vector<int>(knows.begin(), knows.end()));
    }
}

TEST_CASE("task2: a long chain") {
    tira::large_input("a chain of 300,000 people");
    tira::Random random(4);
    std::vector<int> person = random.permutation(300'000);
    std::vector<int> want(person.begin() + 50'000, person.begin() + 250'001);
    std::ranges::sort(want);
    CHECK(who_knows(Graph(300'000, chain(person)), person[100'000], {person[250'000], person[50'000]}) == want);
}

TEST_CASE("task2: many people who can keep a secret") {
    tira::large_input("200,000 people, and half of them can keep a secret");
    const int n = 200'000;
    Edges edges;
    std::vector<int> silent, want(n - 1);
    for (int i = 1; i < n - 1; i++) edges.push_back({0, i});
    for (int i = 1; i < n; i += 2) silent.push_back(i);
    std::iota(want.begin(), want.end(), 0);
    CHECK(who_knows(Graph(n, edges), 0, silent) == want);
}

TEST_CASE("task3: small rows") {
    CHECK(best_row({5, 3, 1, 4}, {{0, 2}, {2, 3}}) == std::vector{1, 3, 4, 5});
    CHECK(best_row({5, 3, 1, 4}, {}) == std::vector{5, 3, 1, 4});
    CHECK(best_row({5, 3, 1, 4}, {{3, 1}, {1, 0}, {0, 2}}) == std::vector{1, 3, 4, 5});
    CHECK(best_row({4, 3, 2, 1}, {{0, 1}, {2, 3}}) == std::vector{3, 4, 1, 2});
    CHECK(best_row({2, 1, 2, 1}, {{0, 3}, {1, 2}}) == std::vector{1, 1, 2, 2});
    CHECK(best_row({7}, {}) == std::vector{7});
}

TEST_CASE("task3: random rows") {
    tira::Random random(5);
    for (int round = 0; round < 250; round++) {
        int n = static_cast<int>(random.number(1, std::min(6, 2 + round / 20)));
        std::vector<int> parcels = random.numbers(n, 1, 3 + round / 20);
        Edges swaps = random_edges(random, n, 10 + round % 40);
        // All rows that the robot can create.
        std::set<std::vector<int>> seen = {parcels};
        std::vector<std::vector<int>> rows = {parcels};
        for (std::size_t i = 0; i < rows.size(); i++) {
            for (auto [a, b] : swaps) {
                std::vector<int> row = rows[i];
                std::swap(row[a], row[b]);
                if (seen.insert(row).second) rows.push_back(row);
            }
        }
        CAPTURE(parcels);
        CAPTURE(swaps);
        REQUIRE(best_row(parcels, swaps) == *seen.begin());
    }
}

TEST_CASE("task3: a long row") {
    tira::large_input("200,000 parcels in two long chains of swaps");
    const int n = 200'000;
    tira::Random random(6);
    std::vector<int> parcels = random.numbers(n, 1, 1'000'000'000);
    std::vector<int> odd, even, want(n);
    for (int i = 0; i < n; i++) (i % 2 ? odd : even).push_back(parcels[i]);
    std::ranges::sort(odd);
    std::ranges::sort(even);
    for (int i = 0; i < n; i++) want[i] = (i % 2 ? odd : even)[i / 2];
    Edges swaps;
    for (int i = 2; i < n; i++) swaps.push_back({i - 2, i});
    random.shuffle(swaps);
    CHECK(best_row(parcels, swaps) == want);
}

TEST_CASE("task4: small classes") {
    CHECK(two_teams(Graph(3, {{0, 1}, {1, 2}})) == std::vector{1, 2, 1});
    CHECK(two_teams(Graph(5, example_edges)) == std::vector<int>{});
    CHECK(two_teams(Graph(3, {})) == std::vector{1, 1, 1});
    CHECK(two_teams(Graph(4, {{0, 1}, {1, 2}, {2, 3}, {3, 0}})) == std::vector{1, 2, 1, 2});
    CHECK(two_teams(Graph(5, {{0, 1}, {1, 2}, {2, 3}, {3, 4}, {4, 0}})) == std::vector<int>{});
    CHECK(two_teams(Graph(4, {{0, 3}, {1, 2}})) == std::vector{1, 1, 2, 2});
    CHECK(two_teams(Graph(5, {{0, 1}, {2, 3}, {3, 4}, {4, 2}})) == std::vector<int>{});
}

TEST_CASE("task4: random classes") {
    tira::Random random(7);
    for (int round = 0; round < 300; round++) {
        int n = static_cast<int>(random.number(1, 3 + round / 50));
        Edges edges = random_edges(random, n, 10 + round % 35);
        // The first list that works. In this list, the smallest student of each component is in team 1.
        std::vector<int> want;
        for (int number = 0; number < (1 << n) && want.empty(); number++) {
            std::vector<int> teams(n);
            for (int i = 0; i < n; i++) teams[i] = 1 + ((number >> (n - 1 - i)) & 1);
            if (std::ranges::all_of(edges, [&](auto edge) { return teams[edge.first] != teams[edge.second]; })) want = teams;
        }
        CAPTURE(n);
        CAPTURE(edges);
        REQUIRE(two_teams(Graph(n, edges)) == want);
    }
}

TEST_CASE("task4: a large class") {
    tira::large_input("a circle of 200,000 students");
    const int n = 200'000;
    tira::Random random(8);
    std::vector<int> student = random.permutation(n);
    int first = static_cast<int>(std::ranges::find(student, 0) - student.begin());
    std::vector<int> want(n);
    for (int i = 0; i < n; i++) want[student[i]] = 1 + std::abs(i - first) % 2;
    Edges edges = chain(student);
    edges.push_back({student[n - 1], student[0]});
    CHECK(two_teams(Graph(n, edges)) == want);
    edges.push_back({student[10], student[1000]});
    CHECK(two_teams(Graph(n, edges)) == std::vector<int>{});
}

TEST_CASE("task5: small maps") {
    Graph graph(5, example_edges);
    CHECK(nearest_station(graph, {2, 4}) == std::vector{1, 1, 0, 1, 0});
    CHECK(nearest_station(graph, {0}) == std::vector{0, 1, 1, 1, 2});
    CHECK(nearest_station(graph, {0, 1, 2, 3, 4}) == std::vector{0, 0, 0, 0, 0});
    CHECK(nearest_station(graph, {}) == std::vector{-1, -1, -1, -1, -1});
    CHECK(nearest_station(Graph(5, {{0, 1}, {1, 2}, {3, 4}}), {2}) == std::vector{2, 1, 0, -1, -1});
}

TEST_CASE("task5: random maps") {
    tira::Random random(9);
    for (int round = 0; round < 300; round++) {
        int n = static_cast<int>(random.number(1, 3 + round / 20));
        Edges edges = random_edges(random, n, 10 + round % 25);
        std::vector<int> stations;
        for (int town = 0; town < n; town++) {
            if (random.number(0, 3) == 0) stations.push_back(town);
        }
        random.shuffle(stations);
        std::vector<std::vector<int>> distance = all_distances(n, edges);
        std::vector<int> want(n, none);
        for (int town = 0; town < n; town++) {
            for (int station : stations) want[town] = std::min(want[town], distance[town][station]);
            if (want[town] == none) want[town] = -1;
        }
        CAPTURE(n);
        CAPTURE(edges);
        CAPTURE(stations);
        REQUIRE(nearest_station(Graph(n, edges), stations) == want);
    }
}

TEST_CASE("task5: a large map") {
    tira::large_input("100,000 towns in a long line, with stations in every second town of the first half");
    const int n = 100'000;
    tira::Random random(10);
    std::vector<int> town = random.permutation(n);
    std::vector<int> stations, want(n);
    for (int i = 0; i < n / 2; i += 2) stations.push_back(town[i]);
    for (int i = 0; i < n; i++) want[town[i]] = i < n / 2 ? i % 2 : i - (n / 2 - 2);
    CHECK(nearest_station(Graph(n, chain(town)), stations) == want);
}

TEST_CASE("task6: small maps") {
    Graph graph(5, example_edges);
    CHECK(count_shortest_paths(graph, 0, 4) == 2);
    CHECK(count_shortest_paths(graph, 0, 3) == 1);
    CHECK(count_shortest_paths(graph, 2, 4) == 1);
    CHECK(count_shortest_paths(graph, 1, 2) == 2);
    CHECK(count_shortest_paths(graph, 3, 3) == 1);
    CHECK(count_shortest_paths(Graph(3, {{0, 1}}), 0, 2) == 0);
}

namespace {
// Goes through all paths with exactly `steps` edges.
long long count_paths(const std::vector<std::vector<int>>& distance, int a, int b) {
    if (a == b) return 1;
    long long result = 0;
    for (int next = 0; next < static_cast<int>(distance.size()); next++) {
        if (distance[a][next] == 1 && distance[next][b] == distance[a][b] - 1) result += count_paths(distance, next, b);
    }
    return result;
}
}  // namespace

TEST_CASE("task6: random maps") {
    tira::Random random(11);
    for (int round = 0; round < 300; round++) {
        int n = static_cast<int>(random.number(1, 3 + round / 25));
        Edges edges = random_edges(random, n, 15 + round % 35);
        int a = static_cast<int>(random.number(0, n - 1));
        int b = static_cast<int>(random.number(0, n - 1));
        std::vector<std::vector<int>> distance = all_distances(n, edges);
        CAPTURE(n);
        CAPTURE(edges);
        CAPTURE(a);
        CAPTURE(b);
        REQUIRE(count_shortest_paths(Graph(n, edges), a, b) == (distance[a][b] == none ? 0 : count_paths(distance, a, b)));
    }
}

TEST_CASE("task6: very many paths") {
    tira::large_input("100,000 places and 2^59 paths");
    // 59 squares in a row. In each of them, there are two ways from one corner to the next one.
    Edges edges;
    int end = 0, next = 1;
    for (int i = 0; i < 59; i++) {
        for (int side : {next, next + 1}) {
            edges.push_back({end, side});
            edges.push_back({side, next + 2});
        }
        end = next + 2;
        next += 3;
    }
    // Then a long road without any other ways.
    for (; next < 100'000; next++) {
        edges.push_back({end, next});
        end = next;
    }
    CHECK(count_shortest_paths(Graph(100'000, edges), 0, end) == (1LL << 59));
}

TEST_CASE("task6: the streets of a city") {
    // From one corner of a grid to the opposite one, there are 118264581564861424 shortest paths.
    const int size = 31;
    Edges edges;
    for (int y = 0; y < size; y++) {
        for (int x = 0; x < size; x++) {
            if (x + 1 < size) edges.push_back({y * size + x, y * size + x + 1});
            if (y + 1 < size) edges.push_back({y * size + x, y * size + x + size});
        }
    }
    CHECK(count_shortest_paths(Graph(size * size, edges), 0, size * size - 1) == 118264581564861424);
}

TEST_CASE("task7: small maps") {
    CHECK(largest_lake({"~~~~~~~~~",
                        "~######~~",
                        "~#~#~~##~",
                        "~###~###~",
                        "~#~~###~~",
                        "~######~~",
                        "~~~~~~~~~"}) == 3);
    CHECK(largest_lake({"~~~", "~~~", "~~~"}) == 0);
    CHECK(largest_lake({"###", "###", "###"}) == 0);
    CHECK(largest_lake({"###", "#~#", "###"}) == 1);
    CHECK(largest_lake({"#~#", "#~#", "###"}) == 0);
    CHECK(largest_lake({"~"}) == 0);
    CHECK(largest_lake({"#####", "#~~~#", "#####"}) == 3);
    // Two squares that only touch at a corner don't belong together.
    CHECK(largest_lake({"####", "#~##", "##~#", "####"}) == 1);
    // This water is connected with the sea on the left side.
    CHECK(largest_lake({"#####", "#~~~#", "#~#~#", "~~#~#", "#####"}) == 0);
}

TEST_CASE("task7: random maps") {
    tira::Random random(12);
    for (int round = 0; round < 400; round++) {
        int height = static_cast<int>(random.number(1, 3 + round / 60));
        int width = static_cast<int>(random.number(1, 3 + round / 60));
        std::vector<std::string> map;
        for (int y = 0; y < height; y++) map.push_back(random.text(width, round % 2 ? "~#" : "~##"));
        // Each square of water begins with a number of its own. Then the smallest number wins.
        // The squares at the edge begin with 0.
        std::vector<std::vector<int>> number(height, std::vector<int>(width));
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                bool edge = y == 0 || x == 0 || y == height - 1 || x == width - 1;
                number[y][x] = edge ? 0 : 1 + y * width + x;
            }
        }
        for (bool changed = true; changed;) {
            changed = false;
            auto join = [&](int y1, int x1, int y2, int x2) {
                if (map[y1][x1] != '~' || map[y2][x2] != '~' || number[y1][x1] == number[y2][x2]) return;
                number[y1][x1] = number[y2][x2] = std::min(number[y1][x1], number[y2][x2]);
                changed = true;
            };
            for (int y = 0; y < height; y++) {
                for (int x = 0; x < width; x++) {
                    if (y + 1 < height) join(y, x, y + 1, x);
                    if (x + 1 < width) join(y, x, y, x + 1);
                }
            }
        }
        std::vector<int> size(height * width + 1);
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) size[number[y][x]] += map[y][x] == '~';
        }
        size[0] = 0;
        CAPTURE(lines(map));
        REQUIRE(largest_lake(map) == std::ranges::max(size));
    }
}

TEST_CASE("task7: large maps") {
    tira::large_input("1,000 rows and 1,000 columns");
    std::vector<std::string> map(1000, "#" + std::string(998, '~') + "#");
    map.front() = map.back() = std::string(1000, '#');
    CHECK(largest_lake(map) == 998 * 998);
    map[500][999] = '~';
    CHECK(largest_lake(map) == 0);
}

namespace {
// The number of steps to each square, or -1.
std::vector<std::vector<int>> steps_from(const std::vector<std::string>& maze, Square start) {
    int height = static_cast<int>(maze.size()), width = static_cast<int>(maze[0].size());
    std::vector<std::vector<int>> steps(height, std::vector<int>(width, -1));
    std::vector<Square> squares = {start};
    steps[start.y][start.x] = 0;
    for (std::size_t i = 0; i < squares.size(); i++) {
        auto [y, x] = squares[i];
        for (Square next : {Square{y - 1, x}, Square{y + 1, x}, Square{y, x - 1}, Square{y, x + 1}}) {
            if (next.y < 0 || next.x < 0 || next.y == height || next.x == width) continue;
            if (maze[next.y][next.x] != '.' || steps[next.y][next.x] != -1) continue;
            steps[next.y][next.x] = steps[y][x] + 1;
            squares.push_back(next);
        }
    }
    return steps;
}
}  // namespace

TEST_CASE("task8: small mazes") {
    std::vector<std::string> maze = {"########",
                                     "#......#",
                                     "#.#.##.#",
                                     "#.##...#",
                                     "#....#.#",
                                     "########"};
    CHECK(shortest_way(maze, {2, 3}, {4, 3}) == 2);
    CHECK(shortest_way(maze, {1, 1}, {4, 6}) == 8);
    CHECK(shortest_way(maze, {4, 4}, {4, 6}) == 2);
    CHECK(shortest_way(maze, {4, 1}, {1, 6}) == 8);
    CHECK(shortest_way(maze, {1, 1}, {1, 1}) == 0);
    CHECK(shortest_way({"#####", "#.#.#", "#####"}, {1, 1}, {1, 3}) == 2);
    CHECK(shortest_way({"######", "#.##.#", "######"}, {1, 1}, {1, 4}) == -1);
    CHECK(shortest_way({"#######", "#.#.#.#", "#######"}, {1, 1}, {1, 5}) == -1);
    CHECK(shortest_way({"#######", "#.#.#.#", "#...###", "#######"}, {1, 1}, {1, 5}) == 6);
}

TEST_CASE("task8: random mazes") {
    tira::Random random(13);
    for (int round = 0; round < 300; round++) {
        int height = static_cast<int>(random.number(3, 4 + round / 50));
        int width = static_cast<int>(random.number(3, 4 + round / 30));
        std::vector<std::string> maze;
        for (int y = 0; y < height; y++) maze.push_back(y == 0 || y == height - 1 ? std::string(width, '#') : "#" + random.text(width - 2, round % 2 ? ".#" : ".##") + "#");
        Square start = {static_cast<int>(random.number(1, height - 2)), static_cast<int>(random.number(1, width - 2))};
        Square end = {static_cast<int>(random.number(1, height - 2)), static_cast<int>(random.number(1, width - 2))};
        maze[start.y][start.x] = maze[end.y][end.x] = '.';
        // Without the dynamite, and then with each possible square of a wall.
        int want = steps_from(maze, start)[end.y][end.x];
        for (std::string& row : maze) {
            for (char& c : row) {
                if (c != '#') continue;
                c = '.';
                int steps = steps_from(maze, start)[end.y][end.x];
                if (steps != -1 && (want == -1 || steps < want)) want = steps;
                c = '#';
            }
        }
        CAPTURE(lines(maze));
        CAPTURE(start.y);
        CAPTURE(start.x);
        CAPTURE(end.y);
        CAPTURE(end.x);
        REQUIRE(shortest_way(maze, start, end) == want);
    }
}

TEST_CASE("task8: a large maze") {
    tira::large_input("a maze with 700 rows and 700 columns");
    const int size = 700;
    // One long way goes to the right and back again, row by row, and random holes make it shorter.
    std::vector<std::string> maze(size, std::string(size, '#'));
    tira::Random random(14);
    for (int y = 1; y < size - 1; y++) {
        if (y % 2 == 1) {
            maze[y] = "#" + std::string(size - 2, '.') + "#";
        } else {
            maze[y][y % 4 == 0 ? 1 : size - 2] = '.';
            if (y % 10 == 0) maze[y][static_cast<std::size_t>(random.number(1, size - 2))] = '.';
        }
    }
    Square start = {1, 1}, end = {size - 3, size / 2};
    // The best square of a wall for the dynamite: from the start to its neighbour, and from there to the end.
    std::vector<std::vector<int>> from_start = steps_from(maze, start), from_end = steps_from(maze, end);
    int want = from_start[end.y][end.x];
    for (int y = 1; y < size - 1; y++) {
        for (int x = 1; x < size - 1; x++) {
            if (maze[y][x] != '#') continue;
            for (Square a : {Square{y - 1, x}, Square{y + 1, x}, Square{y, x - 1}, Square{y, x + 1}}) {
                for (Square b : {Square{y - 1, x}, Square{y + 1, x}, Square{y, x - 1}, Square{y, x + 1}}) {
                    if (from_start[a.y][a.x] != -1 && from_end[b.y][b.x] != -1) want = std::min(want, from_start[a.y][a.x] + 2 + from_end[b.y][b.x]);
                }
            }
        }
    }
    REQUIRE(want < from_start[end.y][end.x]);
    CHECK(shortest_way(maze, start, end) == want);
}
