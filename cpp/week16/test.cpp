// The tests of week 16. To run the tests of one task: ./w16_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <cstdlib>
#include <limits>
#include <numeric>
#include <set>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

using namespace w16;

namespace {

using List = std::vector<int>;
using Pairs = std::vector<std::pair<int, int>>;
using Edge = std::tuple<int, int, long long>;

int number(tira::Random& random, int low, int high) {
    return static_cast<int>(random.number(low, high));
}

// Two different numbers from 0 to n - 1.
std::pair<int, int> two(tira::Random& random, int n) {
    int a = number(random, 0, n - 1);
    int b = (a + number(random, 1, n - 1)) % n;
    return {a, b};
}

// The smallest cut of a small network, by trying all groups. It's as large as the maximum flow.
// The first group has all nodes of `first`, and it has none of the nodes of `second`.
long long smallest_cut(int n, const std::vector<Edge>& edges, const List& first, const List& second) {
    long long best = std::numeric_limits<long long>::max();
    for (int group = 0; group < (1 << n); group++) {
        auto inside = [&](int node) { return ((group >> node) & 1) == 1; };
        if (!std::ranges::all_of(first, inside) || std::ranges::any_of(second, inside)) continue;
        long long sum = 0;
        for (auto [a, b, capacity] : edges) {
            if (inside(a) && !inside(b)) sum += capacity;
        }
        best = std::min(best, sum);
    }
    return best;
}

}  // namespace

// Task 1

namespace {

struct MeterCase {
    int n = 0;
    std::vector<MeteredPipe> pipes;
    int source = 0;
    int sink = 0;
};

// Sends water along random paths, so the numbers of the meters are right.
MeterCase right_meters(tira::Random& random, int n, int m, int paths, int most) {
    MeterCase c;
    c.n = n;
    List order = random.permutation(n);  // the pipes lead forward in this order
    c.source = order.front();
    c.sink = order.back();
    std::vector<List> next(n);
    for (int i = 0; i < m; i++) {
        int a = number(random, 0, n - 2);
        int b = number(random, a + 1, std::min(n - 1, a + 5));
        next[a].push_back(static_cast<int>(c.pipes.size()));
        c.pipes.push_back({order[a], order[b], 0, 0});
    }
    List place(n);
    for (int i = 0; i < n; i++) place[order[i]] = i;
    for (int k = 0; k < paths; k++) {
        List path;
        int at = 0;
        while (at != n - 1 && !next[at].empty()) {
            path.push_back(next[at][number(random, 0, static_cast<int>(next[at].size()) - 1)]);
            at = place[c.pipes[path.back()].b];
        }
        if (at != n - 1) continue;
        int amount = number(random, 1, most);
        for (int i : path) c.pipes[i].meter += amount;
    }
    for (MeteredPipe& pipe : c.pipes) pipe.capacity = pipe.meter + number(random, 0, most);
    return c;
}

long long simple_check(const MeterCase& c) {
    long long size = 0;
    for (int node = 0; node < c.n; node++) {
        long long in = 0;
        long long out = 0;
        for (auto [a, b, capacity, meter] : c.pipes) {
            if (meter < 0 || meter > capacity) return -1;
            if (b == node) in += meter;
            if (a == node) out += meter;
        }
        if (node == c.source) size = out;
        if (node != c.source && node != c.sink && in != out) return -1;
    }
    return size;
}

}  // namespace

TEST_CASE("task1: a few networks") {
    std::vector<MeteredPipe> pipes = {{0, 1, 4, 4}, {0, 2, 6, 3}, {1, 2, 8, 1}, {1, 3, 3, 3}, {2, 4, 4, 4}, {3, 4, 5, 3}};
    CHECK(measured_flow(5, pipes, 0, 4) == 7);
    pipes[3].meter = 2;
    CHECK(measured_flow(5, pipes, 0, 4) == -1);
    CHECK(measured_flow(2, {}, 0, 1) == 0);
    CHECK(measured_flow(2, {{1, 0, 5, 5}}, 1, 0) == 5);
    CHECK(measured_flow(2, {{1, 0, 5, 6}}, 1, 0) == -1);
    CHECK(measured_flow(3, {{0, 1, 5, -2}, {1, 2, 5, -2}}, 0, 2) == -1);
    // The water between the nodes 1 and 2 goes round in a circle. This is allowed.
    CHECK(measured_flow(4, {{0, 1, 9, 1}, {1, 2, 9, 4}, {2, 1, 9, 4}, {1, 3, 9, 1}}, 0, 3) == 1);
    // Water that comes out of nowhere, and water that gets lost
    CHECK(measured_flow(4, {{0, 1, 9, 1}, {2, 3, 9, 1}}, 0, 3) == -1);
}

TEST_CASE("task1: random networks") {
    tira::Random random(1601);
    for (int round = 0; round < 600; round++) {
        int n = 2 + round / 80;
        MeterCase c = right_meters(random, n, number(random, 1, 2 + round / 30), number(random, 0, 4), 5);
        if (number(random, 0, 1) == 0) c.pipes[number(random, 0, static_cast<int>(c.pipes.size()) - 1)].meter += number(random, -2, 2);
        std::string input = std::format("{} nodes, from {} to {}, pipes (a, b, capacity, meter):", n, c.source, c.sink);
        for (auto [a, b, capacity, meter] : c.pipes) input += std::format(" ({}, {}, {}, {})", a, b, capacity, meter);
        CAPTURE(input);
        REQUIRE(measured_flow(n, c.pipes, c.source, c.sink) == simple_check(c));
    }
}

TEST_CASE("task1: large amounts") {
    MeterCase c;
    c.n = 1002;
    c.source = 0;
    c.sink = 1001;
    for (int i = 1; i <= 1000; i++) {
        c.pipes.push_back({0, i, 1'000'000'000, 1'000'000'000});
        c.pipes.push_back({i, 1001, 1'000'000'000, 1'000'000'000});
    }
    CHECK(measured_flow(c.n, c.pipes, c.source, c.sink) == 1'000'000'000'000);
    c.pipes.push_back({7, 8, 1'000'000'000, 1});
    CHECK(measured_flow(c.n, c.pipes, c.source, c.sink) == -1);
}

TEST_CASE("task1: many pipes") {
    // The water goes through all nodes, and there are two pipes from each node to the next one.
    tira::Random random(1602);
    List order = random.permutation(100'000);
    MeterCase c;
    c.n = 100'000;
    c.source = order.front();
    c.sink = order.back();
    for (int i = 0; i + 1 < 100'000; i++) {
        c.pipes.push_back({order[i], order[i + 1], 700, 600});
        c.pipes.push_back({order[i], order[i + 1], 500, 400});
    }
    random.shuffle(c.pipes);
    tira::large_input("100,000 nodes and 199,998 pipes");
    CHECK(measured_flow(c.n, c.pipes, c.source, c.sink) == 1000);
    c.pipes[150'000].meter += 1;
    CHECK(measured_flow(c.n, c.pipes, c.source, c.sink) == -1);
}

// Task 2

namespace {

struct FestivalCase {
    int n = 0;
    std::vector<Path> paths;
    Pairs stages;
    Pairs stations;
};

FestivalCase festival(tira::Random& random, int n, int m, int places, int most) {
    FestivalCase c;
    c.n = n;
    for (int i = 0; i < m; i++) {
        auto [a, b] = two(random, n);
        c.paths.push_back({a, b, number(random, 0, most)});
    }
    for (int i = 0; i < places; i++) {
        c.stages.push_back({number(random, 0, n - 1), number(random, 0, most)});
        c.stations.push_back({number(random, 0, n - 1), number(random, 0, most)});
    }
    return c;
}

}  // namespace

TEST_CASE("task2: a few festivals") {
    std::vector<Path> paths = {{0, 2, 60}, {1, 2, 20}, {1, 4, 5}, {2, 3, 100}};
    CHECK(people_home(5, paths, {{0, 50}, {1, 30}}, {{3, 40}, {4, 25}}) == 45);
    CHECK(people_home(5, paths, {{0, 50}, {1, 30}}, {{3, 100}, {4, 25}}) == 75);
    CHECK(people_home(2, {{1, 0, 10}}, {{0, 10}}, {{1, 10}}) == 0);
    CHECK(people_home(2, {}, {{0, 10}, {1, 5}}, {{0, 7}}) == 7);
    CHECK(people_home(2, {{0, 1, 4}, {0, 1, 3}}, {{0, 10}, {0, 10}}, {{1, 5}, {1, 1}}) == 6);
    CHECK(people_home(3, {{0, 1, 5}, {1, 2, 5}}, {}, {{2, 8}}) == 0);
    int billion = 1'000'000'000;
    CHECK(people_home(4, {{0, 1, billion}, {0, 2, billion}, {0, 3, billion}}, {{0, billion}, {0, billion}, {0, billion}, {0, billion}},
                      {{1, billion}, {2, billion}, {3, billion}}) == 3'000'000'000);
}

TEST_CASE("task2: random festivals") {
    tira::Random random(1603);
    for (int round = 0; round < 500; round++) {
        int n = 2 + round / 120;
        FestivalCase c = festival(random, n, number(random, 0, 3 + round / 60), number(random, 0, 1 + round / 200), 9);
        std::vector<Edge> edges;
        std::string input = std::format("{} places, paths (a, b, people):", n);
        for (auto [a, b, people] : c.paths) {
            input += std::format(" ({}, {}, {})", a, b, people);
            edges.push_back({a, b, people});
        }
        for (auto [place, people] : c.stages) edges.push_back({n, place, people});
        for (auto [place, seats] : c.stations) edges.push_back({place, n + 1, seats});
        input += std::format("; stages {}; stations {}", c.stages, c.stations);
        CAPTURE(input);
        REQUIRE(people_home(n, c.paths, c.stages, c.stations) == smallest_cut(n + 2, edges, {n}, {n + 1}));
    }
}

TEST_CASE("task2: a large festival") {
    // The stages and the stations are larger than the paths, so not everyone gets home.
    tira::Random random(1604);
    FestivalCase c = festival(random, 2000, 20'000, 40, 100'000'000);
    for (auto& [place, people] : c.stages) people *= 10;
    for (auto& [place, seats] : c.stations) seats *= 10;
    tira::large_input("2,000 places and 20,000 paths");
    CHECK(people_home(c.n, c.paths, c.stages, c.stations) == 15'013'294'404);
}

// Task 3

namespace {

// Can the virus still get to a server? The positions in `cut` are the cables that we've cut.
bool virus_arrives(int n, const std::vector<Cable>& cables, const List& infected, const List& servers, const List& cut) {
    std::vector<char> is_cut(cables.size());
    for (int i : cut) is_cut[i] = 1;
    std::vector<List> next(n);
    for (std::size_t i = 0; i < cables.size(); i++) {
        if (is_cut[i]) continue;
        next[cables[i].a].push_back(cables[i].b);
        next[cables[i].b].push_back(cables[i].a);
    }
    std::vector<char> visited(n);
    List queue = infected;
    for (int node : queue) visited[node] = 1;
    for (std::size_t k = 0; k < queue.size(); k++) {
        for (int node : next[queue[k]]) {
            if (!visited[node]) {
                visited[node] = 1;
                queue.push_back(node);
            }
        }
    }
    return std::ranges::any_of(servers, [&](int node) { return visited[node] != 0; });
}

// The damage, or -1 if the positions aren't right or if the virus can still get to a server.
long long damage(int n, const std::vector<Cable>& cables, const List& infected, const List& servers, const List& cut) {
    long long sum = 0;
    for (int i : cut) {
        if (i < 0 || i >= static_cast<int>(cables.size())) return -1;
        sum += cables[i].price;
    }
    if (std::set<int>(cut.begin(), cut.end()).size() != cut.size()) return -1;
    if (virus_arrives(n, cables, infected, servers, cut)) return -1;
    return sum;
}

struct VirusCase {
    int n = 0;
    std::vector<Cable> cables;
    List infected;
    List servers;
};

VirusCase virus(tira::Random& random, int n, int m, int infected, int servers, int most) {
    VirusCase c;
    c.n = n;
    for (int i = 0; i < m; i++) {
        auto [a, b] = two(random, n);
        c.cables.push_back({a, b, number(random, 1, most)});
    }
    List order = random.permutation(n);
    c.infected.assign(order.begin(), order.begin() + infected);
    c.servers.assign(order.begin() + infected, order.begin() + infected + servers);
    return c;
}

}  // namespace

TEST_CASE("task3: a few companies") {
    std::vector<Cable> cables = {{0, 1, 5}, {1, 2, 3}, {0, 2, 4}, {2, 3, 6}, {1, 3, 1}};
    List cut = cables_to_cut(4, cables, {0}, {3});
    std::ranges::sort(cut);
    CHECK(cut == List{3, 4});
    CHECK(cables_to_cut(3, {{0, 1, 5}}, {0}, {2}) == List{});
    CHECK(cables_to_cut(2, {{1, 0, 5}}, {0}, {1}) == List{0});
    CHECK(damage(4, {{0, 1, 2}, {1, 2, 9}, {2, 3, 4}}, {0}, {2, 3}, cables_to_cut(4, {{0, 1, 2}, {1, 2, 9}, {2, 3, 4}}, {0}, {2, 3})) == 2);
    // Two infected computers and two servers
    std::vector<Cable> cross = {{0, 4, 3}, {1, 4, 3}, {4, 2, 5}, {4, 3, 5}};
    CHECK(damage(5, cross, {0, 1}, {2, 3}, cables_to_cut(5, cross, {0, 1}, {2, 3})) == 6);
}

TEST_CASE("task3: random companies") {
    tira::Random random(1605);
    for (int round = 0; round < 500; round++) {
        int n = 2 + round / 70;
        int infected = number(random, 1, std::max(1, n / 3));
        int servers = number(random, 1, std::max(1, n / 3));
        VirusCase c = virus(random, n, number(random, 0, 3 + round / 40), infected, servers, 6);
        std::vector<Edge> edges;
        std::string input = std::format("{} computers, cables (a, b, price):", n);
        for (auto [a, b, price] : c.cables) {
            input += std::format(" ({}, {}, {})", a, b, price);
            edges.push_back({a, b, price});
            edges.push_back({b, a, price});
        }
        input += std::format("; infected {}; servers {}", c.infected, c.servers);
        List cut = cables_to_cut(n, c.cables, c.infected, c.servers);
        CAPTURE(input);
        CAPTURE(cut);
        REQUIRE(damage(n, c.cables, c.infected, c.servers, cut) == smallest_cut(n, edges, c.infected, c.servers));
    }
}

TEST_CASE("task3: a large company") {
    tira::Random random(1606);
    VirusCase c = virus(random, 2000, 10'000, 30, 30, 1'000'000);
    tira::large_input("2,000 computers and 10,000 cables");
    CHECK(damage(c.n, c.cables, c.infected, c.servers, cables_to_cut(c.n, c.cables, c.infected, c.servers)) == 154'006'413);
}

// Task 4

TEST_CASE("task4: a few networks") {
    CHECK(useful_pipes(5, {{0, 1, 4}, {0, 2, 6}, {1, 2, 8}, {1, 3, 3}, {2, 4, 4}, {3, 4, 5}}, 0, 4) == List{3, 4});
    CHECK(useful_pipes(3, {{0, 1, 3}, {1, 2, 3}}, 0, 2) == List{});
    CHECK(useful_pipes(3, {{0, 1, 3}, {1, 2, 4}}, 0, 2) == List{0});
    CHECK(useful_pipes(3, {{0, 1, 3}, {1, 2, 2}}, 0, 2) == List{1});
    CHECK(useful_pipes(2, {{0, 1, 3}, {0, 1, 5}, {1, 0, 9}}, 0, 1) == List{0, 1});
    CHECK(useful_pipes(3, {{0, 1, 1}}, 0, 2) == List{});
    // A pipe from a node that gets no water to the sink can help, but only if water can get there.
    CHECK(useful_pipes(4, {{0, 1, 5}, {1, 3, 2}, {2, 3, 7}}, 0, 3) == List{1});
}

TEST_CASE("task4: random networks") {
    tira::Random random(1607);
    for (int round = 0; round < 500; round++) {
        int n = 2 + round / 100;
        int m = number(random, 0, 2 + round / 50);
        std::vector<Pipe> pipes;
        std::vector<Edge> edges;
        std::string input = std::format("{} nodes, pipes (a, b, capacity):", n);
        for (int i = 0; i < m; i++) {
            auto [a, b] = two(random, n);
            pipes.push_back({a, b, number(random, 1, 4)});
            edges.push_back({a, b, pipes.back().capacity});
            input += std::format(" ({}, {}, {})", a, b, pipes.back().capacity);
        }
        auto [source, sink] = two(random, n);
        input += std::format("; from {} to {}", source, sink);
        long long before = smallest_cut(n, edges, {source}, {sink});
        List expected;
        for (int i = 0; i < m; i++) {
            std::get<2>(edges[i]) += 1;
            if (smallest_cut(n, edges, {source}, {sink}) > before) expected.push_back(i);
            std::get<2>(edges[i]) -= 1;
        }
        CAPTURE(input);
        REQUIRE(useful_pipes(n, pipes, source, sink) == expected);
    }
}

TEST_CASE("task4: a large network") {
    // 19,800 random pipes, and 100 wide ones at the source and at the sink
    tira::Random random(1608);
    std::vector<Pipe> pipes;
    for (int i = 0; i < 19'800; i++) {
        auto [a, b] = two(random, 2000);
        pipes.push_back({a, b, number(random, 1, 1'000'000'000)});
    }
    for (int i = 1; i <= 100; i++) {
        pipes.push_back({0, i, 1'000'000'000});
        pipes.push_back({1998 - i, 1999, 1'000'000'000});
    }
    tira::large_input("2,000 nodes and 20,000 pipes");
    List result = useful_pipes(2000, pipes, 0, 1999);
    long long sum = std::accumulate(result.begin(), result.end(), 0LL);
    CHECK(result.size() == 109);
    CHECK(sum == 2'079'231);
}

// Task 5

namespace {

// Is this a solution? Each person gives a present to someone in their list, and gets one.
bool good_presents(const std::vector<List>& ideas, const List& to) {
    int n = static_cast<int>(ideas.size());
    if (static_cast<int>(to.size()) != n) return false;
    List got(n);
    for (int i = 0; i < n; i++) {
        if (to[i] < 0 || to[i] >= n || got[to[i]]++ > 0) return false;
        if (!std::ranges::contains(ideas[i], to[i])) return false;
    }
    return true;
}

}  // namespace

TEST_CASE("task5: a few groups") {
    CHECK(presents({{1, 2}, {0, 3}, {3}, {0, 1}}) == List{2, 0, 3, 1});
    CHECK(presents({{2}, {2}, {0, 1}}) == List{});
    CHECK(presents({{1}, {0}}) == List{1, 0});
    CHECK(presents({{1}, {}}) == List{});
    CHECK(good_presents({{1, 2}, {0, 2}, {0, 1}}, presents({{1, 2}, {0, 2}, {0, 1}})));
}

TEST_CASE("task5: random groups") {
    tira::Random random(1609);
    int solutions = 0;
    for (int round = 0; round < 600; round++) {
        int n = 2 + round / 120;
        std::vector<List> ideas(n);
        for (int i = 0; i < n; i++) {
            for (int j : random.permutation(n)) {
                if (j != i && number(random, 0, 2) == 0) ideas[i].push_back(j);
            }
        }
        List order(n);
        std::iota(order.begin(), order.end(), 0);
        bool possible = false;
        do {
            possible = possible || good_presents(ideas, order);
        } while (std::ranges::next_permutation(order).found);
        List result = presents(ideas);
        CAPTURE(ideas);
        CAPTURE(result);
        if (possible) {
            solutions++;
            REQUIRE(good_presents(ideas, result));
        } else {
            REQUIRE(result == List{});
        }
    }
    CHECK(solutions > 50);
}

TEST_CASE("task5: a large group") {
    tira::Random random(1610);
    int n = 5000;
    // One solution goes round in a circle. The other ideas are for a small part of the group, so
    // it isn't easy to find.
    List circle = random.permutation(n);
    std::vector<std::set<int>> sets(n);
    for (int i = 0; i < n; i++) sets[circle[i]].insert(circle[(i + 1) % n]);
    int total = n;
    while (total < 100'000) {
        int a = number(random, 0, n - 1);
        int b = circle[number(random, 0, n / 3)];
        if (a != b && sets[a].insert(b).second) total++;
    }
    std::vector<List> ideas(n);
    for (int i = 0; i < n; i++) ideas[i].assign(sets[i].begin(), sets[i].end());
    tira::large_input("5,000 people with 100,000 ideas");
    CHECK(good_presents(ideas, presents(ideas)));
    // Now 1,001 of them only have ideas for the same 1,000 people.
    for (int i = 0; i <= 1000; i++) {
        List& list = ideas[circle[i]];
        list.clear();
        for (int k = 0; k < 10; k++) {
            int to = circle[number(random, 2000, 2999)];
            if (!std::ranges::contains(list, to)) list.push_back(to);
        }
    }
    CHECK(presents(ideas) == List{});
}

// Task 6

namespace {

using Map = std::vector<std::string>;

std::string text(const Map& map) {
    std::string result;
    for (const std::string& row : map) result += "\n" + row;
    return result;
}

// Tries all groups of empty squares.
int simple_lasers(const Map& map) {
    Pairs free;
    for (int y = 0; y < static_cast<int>(map.size()); y++) {
        for (int x = 0; x < static_cast<int>(map[y].size()); x++) {
            if (map[y][x] == '.') free.push_back({y, x});
        }
    }
    int k = static_cast<int>(free.size());
    List hits(k);  // for each square, the squares before it that its light can reach
    for (int i = 0; i < k; i++) {
        for (int j = 0; j < i; j++) {
            auto [y1, x1] = free[j];
            auto [y2, x2] = free[i];
            bool light = y1 == y2 || x1 == x2;
            for (int y = std::min(y1, y2); light && y <= std::max(y1, y2); y++) {
                for (int x = std::min(x1, x2); x <= std::max(x1, x2); x++) light = light && map[y][x] == '.';
            }
            if (light) hits[i] |= 1 << j;
        }
    }
    int best = 0;
    for (int group = 0; group < (1 << k); group++) {
        int count = 0;
        bool good = true;
        for (int i = 0; i < k && good; i++) {
            if ((group >> i) & 1) {
                count++;
                good = (hits[i] & group) == 0;
            }
        }
        if (good) best = std::max(best, count);
    }
    return best;
}

}  // namespace

TEST_CASE("task6: a few buildings") {
    CHECK(most_lasers({"..#.", "....", "#.#."}) == 4);
    CHECK(most_lasers({"."}) == 1);
    CHECK(most_lasers({"#"}) == 0);
    CHECK(most_lasers({"....."}) == 1);
    CHECK(most_lasers({".#.#."}) == 3);
    CHECK(most_lasers({"...", "...", "..."}) == 3);
    CHECK(most_lasers({".#.", "#.#", ".#."}) == 5);
}

TEST_CASE("task6: random buildings") {
    tira::Random random(1611);
    for (int round = 0; round < 300; round++) {
        int height = 1 + round / 100;
        int width = number(random, 1, height == 3 ? 4 : 5);
        Map map(height);
        std::string letters = number(random, 0, 1) == 0 ? "..#" : ".#";
        for (std::string& row : map) row = random.text(width, letters);
        std::string input = text(map);
        CAPTURE(input);
        REQUIRE(most_lasers(map) == simple_lasers(map));
    }
}

TEST_CASE("task6: a large building") {
    tira::Random random(1612);
    Map map(200);
    for (std::string& row : map) row = random.text(200, "...#");
    tira::large_input("a map with 200 rows and 200 columns");
    CHECK(most_lasers(map) == 6774);
    // Without walls, there can be one laser in each row.
    for (std::string& row : map) row = std::string(200, '.');
    CHECK(most_lasers(map) == 200);
}

// Task 7

namespace {

// Finds all paths as groups of towns, and tries which of them have no town in common.
int simple_messengers(int n, const Pairs& roads, int from, int to) {
    std::vector<List> next(n);
    for (auto [a, b] : roads) {
        next[a].push_back(b);
        next[b].push_back(a);
    }
    List paths;
    auto search = [&](this const auto& self, int town, int used) -> void {
        if (town == to) {
            paths.push_back(used & ~(1 << from) & ~(1 << to));
            return;
        }
        for (int other : next[town]) {
            if (((used >> other) & 1) == 0) self(other, used | (1 << other));
        }
    };
    search(from, 1 << from);
    List best(1 << n);  // for each group of towns, the largest number of paths in it
    for (int group = 0; group < (1 << n); group++) {
        for (int path : paths) {
            if (path != 0 && (path & group) == path) best[group] = std::max(best[group], best[group & ~path] + 1);
        }
    }
    int direct = static_cast<int>(std::ranges::count(paths, 0));  // a road without any town on the way
    return best[(1 << n) - 1] + direct;
}

Pairs random_roads(tira::Random& random, int n, int m) {
    std::set<std::pair<int, int>> roads;
    while (static_cast<int>(roads.size()) < m) {
        auto [a, b] = two(random, n);
        roads.insert({std::min(a, b), std::max(a, b)});
    }
    Pairs result(roads.begin(), roads.end());
    random.shuffle(result);
    for (auto& [a, b] : result) {
        if (number(random, 0, 1) == 0) std::swap(a, b);
    }
    return result;
}

}  // namespace

TEST_CASE("task7: a few countries") {
    Pairs roads = {{0, 1}, {1, 4}, {0, 2}, {2, 3}, {3, 4}, {1, 3}, {2, 1}};
    CHECK(most_messengers(5, roads, 0, 4) == 2);
    CHECK(most_messengers(5, roads, 4, 0) == 2);
    roads.push_back({0, 4});
    CHECK(most_messengers(5, roads, 0, 4) == 3);
    CHECK(most_messengers(2, {{1, 0}}, 0, 1) == 1);
    CHECK(most_messengers(3, {{1, 0}}, 0, 2) == 0);
    // All ways lead through the town 3.
    CHECK(most_messengers(7, {{0, 1}, {0, 2}, {1, 3}, {2, 3}, {3, 4}, {3, 5}, {4, 6}, {5, 6}}, 0, 6) == 1);
}

TEST_CASE("task7: random countries") {
    tira::Random random(1613);
    for (int round = 0; round < 600; round++) {
        int n = 2 + round / 120;
        Pairs roads = random_roads(random, n, number(random, 0, n * (n - 1) / 2));
        auto [from, to] = two(random, n);
        CAPTURE(n);
        CAPTURE(roads);
        CAPTURE(from);
        CAPTURE(to);
        REQUIRE(most_messengers(n, roads, from, to) == simple_messengers(n, roads, from, to));
    }
}

TEST_CASE("task7: a large country") {
    // 1,500 roads begin in the first town, and 1,500 end in the last one.
    tira::Random random(1614);
    int n = 5000;
    Pairs roads;
    for (auto [a, b] : random_roads(random, n - 2, 17'000)) roads.push_back({a + 1, b + 1});
    for (int i = 1; i <= 1500; i++) {
        roads.push_back({0, i});
        roads.push_back({n - 1 - i, n - 1});
    }
    tira::large_input("5,000 towns and 20,000 roads");
    CHECK(most_messengers(n, roads, 0, n - 1) == 1486);
}

// Task 8

namespace {

using Ground = std::vector<std::vector<List>>;

Ground random_ground(tira::Random& random, int levels, int height, int width, int low, int high) {
    Ground ground(levels, std::vector<List>(height, List(width)));
    for (auto& level : ground) {
        for (List& row : level) {
            for (int& value : row) value = number(random, low, high);
        }
    }
    return ground;
}

// Tries all groups of blocks. There can be at most 14 blocks.
int simple_mine(const Ground& ground) {
    struct Block {
        int z, y, x;
    };
    std::vector<Block> blocks;
    for (int z = 0; z < static_cast<int>(ground.size()); z++) {
        for (int y = 0; y < static_cast<int>(ground[0].size()); y++) {
            for (int x = 0; x < static_cast<int>(ground[0][0].size()); x++) blocks.push_back({z, y, x});
        }
    }
    int best = 0;
    for (int group = 0; group < (1 << blocks.size()); group++) {
        int sum = 0;
        bool good = true;
        for (std::size_t i = 0; i < blocks.size() && good; i++) {
            if (((group >> i) & 1) == 0) continue;
            sum += ground[blocks[i].z][blocks[i].y][blocks[i].x];
            for (std::size_t j = 0; j < i; j++) {
                int distance = std::abs(blocks[i].y - blocks[j].y) + std::abs(blocks[i].x - blocks[j].x);
                if (blocks[j].z == blocks[i].z - 1 && distance <= 1 && ((group >> j) & 1) == 0) good = false;
            }
        }
        if (good) best = std::max(best, sum);
    }
    return best;
}

}  // namespace

TEST_CASE("task8: a few mines") {
    Ground ground(2, std::vector<List>(3, List(3, -1)));
    ground[1][1][1] = 9;
    CHECK(best_mine(ground) == 4);
    ground[1][1][1] = 5;
    CHECK(best_mine(ground) == 0);
    CHECK(best_mine({{{7}}}) == 7);
    CHECK(best_mine({{{-7}}}) == 0);
    CHECK(best_mine({{{3, -2, 4}}}) == 7);
    CHECK(best_mine({{{-3}}, {{-2}}, {{6}}}) == 1);
    CHECK(best_mine({{{-1, -1, -1}}, {{5, -9, 5}}}) == 7);
}

TEST_CASE("task8: random mines") {
    tira::Random random(1615);
    struct Size {
        int levels, height, width;
    };
    std::vector<Size> sizes = {{1, 2, 2}, {2, 1, 2}, {2, 1, 3}, {2, 2, 2}, {3, 1, 3}, {2, 2, 3}, {3, 2, 2}, {4, 1, 3}};
    for (int round = 0; round < 240; round++) {
        auto [levels, height, width] = sizes[round / 30];
        Ground ground = random_ground(random, levels, height, width, -5, 6);
        CAPTURE(ground);
        REQUIRE(best_mine(ground) == simple_mine(ground));
    }
}

TEST_CASE("task8: a large mine") {
    // Most of the blocks have no gold, but deep in the ground there are some with a lot of it.
    tira::Random random(1616);
    Ground ground = random_ground(random, 10, 30, 30, -20, -1);
    for (int i = 0; i < 400; i++) {
        ground[number(random, 0, 9)][number(random, 0, 29)][number(random, 0, 29)] = number(random, 100, 1000);
    }
    tira::large_input("10 levels with 30 rows and 30 columns");
    CHECK(best_mine(ground) == 148'838);
}
