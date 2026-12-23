// The tests of week 7. To run the tests of one task: ./w07_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong. Trees are shown as text, like in the
// material: 1(4(3, 7), 5, 2(6)).
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <functional>
#include <map>
#include <numeric>
#include <string>
#include <utility>
#include <vector>

using namespace w07;

namespace {

// A tree as a list: the value and the parent of each node. Each parent comes before
// its children, and the root is the node 0.
struct Flat {
    std::vector<int> value;
    std::vector<int> parent;
    int size() const { return static_cast<int>(value.size()); }
};

// A random tree. Each node hangs below one of the `near` nodes before it, so a small
// number gives a deep tree. No node has a depth of more than `height`.
Flat random_tree(tira::Random& random, int n, int near, int height = 1000) {
    Flat tree;
    std::vector<int> depth;
    for (int i = 0; i < n; i++) {
        int parent = -1;
        if (i > 0) {
            parent = static_cast<int>(random.number(std::max(0, i - near), i - 1));
            while (depth[parent] == height) parent = static_cast<int>(random.number(0, parent - 1));
        }
        tree.value.push_back(static_cast<int>(random.number(-20, 99)));
        tree.parent.push_back(parent);
        depth.push_back(parent < 0 ? 0 : depth[parent] + 1);
    }
    return tree;
}

// The same tree with nodes. It is built from the leaves to the root.
Node to_nodes(const Flat& flat) {
    std::vector<Node> nodes;
    for (int value : flat.value) nodes.push_back({value});
    for (int i = flat.size() - 1; i > 0; i--) {
        std::ranges::reverse(nodes[i].children);
        nodes[flat.parent[i]].children.push_back(std::move(nodes[i]));
    }
    std::ranges::reverse(nodes[0].children);
    return std::move(nodes[0]);
}

Employee to_company(const Flat& flat) {
    std::vector<Employee> people;
    for (int i = 0; i < flat.size(); i++) people.push_back({"person" + std::to_string(i)});
    for (int i = flat.size() - 1; i > 0; i--) {
        std::ranges::reverse(people[i].team);
        people[flat.parent[i]].team.push_back(std::move(people[i]));
    }
    std::ranges::reverse(people[0].team);
    return std::move(people[0]);
}

void write(const Node& node, std::string& text) {
    text += std::to_string(node.value);
    for (std::size_t i = 0; i < node.children.size(); i++) {
        text += i == 0 ? "(" : ", ";
        write(node.children[i], text);
    }
    if (!node.children.empty()) text += ")";
}

std::string to_text(const Node& tree) {
    std::string text;
    write(tree, text);
    return text;
}

// The tree at the beginning of the chapter.
Node example() {
    return {1, {Node{4, {Node{3}, Node{7}}}, Node{5}, Node{2, {Node{6}}}}};
}

std::vector<int> depths_of(const Flat& tree) {
    std::vector<int> depth(tree.size());
    for (int i = 1; i < tree.size(); i++) depth[i] = depth[tree.parent[i]] + 1;
    return depth;
}

}  // namespace

TEST_CASE("task1: small trees") {
    CHECK(leaf_sum(example()) == 21);
    CHECK(leaf_sum({5}) == 5);
    CHECK(leaf_sum({5, {Node{-3}}}) == -3);
    CHECK(leaf_sum({0, {Node{1}, Node{2}, Node{3, {Node{4}, Node{5}}}}}) == 12);
}

TEST_CASE("task1: random trees") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        Flat flat = random_tree(random, static_cast<int>(random.number(1, 2 + round / 8)), 1 + round % 6);
        std::vector<bool> leaf(flat.size(), true);
        for (int i = 1; i < flat.size(); i++) leaf[flat.parent[i]] = false;
        long long want = 0;
        for (int i = 0; i < flat.size(); i++) want += leaf[i] ? flat.value[i] : 0;
        Node tree = to_nodes(flat);
        CAPTURE(to_text(tree));
        REQUIRE(leaf_sum(tree) == want);
    }
}

TEST_CASE("task1: a large tree") {
    tira::large_input("1,000,000 leaves with the value 2,000,000,000");
    Node tree = {1, std::vector<Node>(1000, Node{1, std::vector<Node>(1000, Node{2'000'000'000})})};
    CHECK(leaf_sum(tree) == 2'000'000'000'000'000);
}

namespace {
// The best result of all orders in which a person can call the children.
int minutes_slow(const Node& person) {
    std::vector<int> times;
    for (const Node& child : person.children) times.push_back(minutes_slow(child));
    std::ranges::sort(times);
    int best = 1'000'000;
    do {
        int result = 0;
        for (std::size_t i = 0; i < times.size(); i++) result = std::max(result, static_cast<int>(i) + 1 + times[i]);
        best = std::min(best, result);
    } while (std::ranges::next_permutation(times).found);
    return best;
}
}  // namespace

TEST_CASE("task2: small companies") {
    CHECK(minutes(example()) == 3);
    CHECK(minutes({1}) == 0);
    CHECK(minutes({1, {Node{2}}}) == 1);
    CHECK(minutes({1, {Node{2}, Node{3}, Node{4}}}) == 3);
    CHECK(minutes({1, {Node{2, {Node{3, {Node{4}}}}}}}) == 3);
    CHECK(minutes({1, {Node{2}, Node{3}, Node{4, {Node{5}, Node{6}, Node{7}}}}}) == 4);
}

TEST_CASE("task2: random companies") {
    tira::Random random(2);
    for (int round = 0; round < 300; round++) {
        Node tree = to_nodes(random_tree(random, static_cast<int>(random.number(1, 2 + round / 20)), 1 + round % 7));
        CAPTURE(to_text(tree));
        REQUIRE(minutes(tree) == minutes_slow(tree));
    }
}

TEST_CASE("task2: large companies") {
    tira::large_input("500,000 people who all work for the boss");
    CHECK(minutes({1, std::vector<Node>(499'999, Node{2})}) == 499'999);
    tira::large_input("500,000 people on 1,000 levels");
    // Each of the first 1,000 people has one child on the way down and 499 others.
    Flat flat;
    for (int i = 0; i < 1000; i++) {
        flat.value.push_back(i);
        flat.parent.push_back(i - 1);
    }
    for (int i = 1000; i < 500'000; i++) {
        flat.value.push_back(i);
        flat.parent.push_back(i % 1000);
    }
    // The boss calls the person on the way down first, and so does everybody else. The last person learns
    // the news after 999 minutes and still has to call 499 others.
    CHECK(minutes(to_nodes(flat)) == 1498);
}

TEST_CASE("task3: small trees") {
    CHECK(widest_level(example()) == 3);
    CHECK(widest_level({1}) == 1);
    CHECK(widest_level({1, {Node{2, {Node{3}}}}}) == 1);
    CHECK(widest_level({1, {Node{2, {Node{3}, Node{4}}}, Node{5, {Node{6}, Node{7}}}}}) == 4);
}

TEST_CASE("task3: random trees") {
    tira::Random random(3);
    for (int round = 0; round < 300; round++) {
        Flat flat = random_tree(random, static_cast<int>(random.number(1, 2 + round / 8)), 1 + round % 9);
        std::map<int, int> count;
        for (int depth : depths_of(flat)) count[depth]++;
        int want = 0;
        for (auto [depth, nodes] : count) want = std::max(want, nodes);
        Node tree = to_nodes(flat);
        CAPTURE(to_text(tree));
        REQUIRE(widest_level(tree) == want);
    }
}

TEST_CASE("task3: a large tree") {
    tira::large_input("1,000,000 nodes on 1,000 levels");
    tira::Random random(31);
    Flat flat = random_tree(random, 1'000'000, 500);
    std::vector<int> count(1001);
    for (int depth : depths_of(flat)) count[depth]++;
    CHECK(widest_level(to_nodes(flat)) == std::ranges::max(count));
}

TEST_CASE("task4: a small company") {
    Employee boss = {"Emilia", {Employee{"Antti"}, Employee{"Leena", {Employee{"Jussi"}}}, Employee{"Matti", {Employee{"Sasu"}, Employee{"Olga"}}}}};
    CHECK(common_boss(boss, "Jussi", "Sasu") == "Emilia");
    CHECK(common_boss(boss, "Jussi", "Leena") == "Leena");
    CHECK(common_boss(boss, "Leena", "Jussi") == "Leena");
    CHECK(common_boss(boss, "Olga", "Sasu") == "Matti");
    CHECK(common_boss(boss, "Antti", "Emilia") == "Emilia");
    CHECK(common_boss(boss, "Sasu", "Sasu") == "Sasu");
}

TEST_CASE("task4: random companies") {
    tira::Random random(4);
    for (int round = 0; round < 300; round++) {
        Flat flat = random_tree(random, static_cast<int>(random.number(1, 2 + round / 8)), 1 + round % 9);
        Employee boss = to_company(flat);
        for (int k = 0; k < 5; k++) {
            int a = static_cast<int>(random.number(0, flat.size() - 1)), b = static_cast<int>(random.number(0, flat.size() - 1));
            std::vector<bool> above(flat.size());
            for (int i = a; i >= 0; i = flat.parent[i]) above[i] = true;
            int want = b;
            while (!above[want]) want = flat.parent[want];
            CAPTURE(flat.parent);  // the boss of person i is person parent[i]
            CAPTURE(a);
            CAPTURE(b);
            REQUIRE(common_boss(boss, "person" + std::to_string(a), "person" + std::to_string(b)) == "person" + std::to_string(want));
        }
    }
}

TEST_CASE("task4: a large company") {
    tira::large_input("500,000 people on 1,000 levels");
    Flat flat;
    for (int i = 0; i < 500'000; i++) {
        flat.value.push_back(0);
        flat.parent.push_back(i < 1000 ? i - 1 : 999 - i % 500);
    }
    Employee boss = to_company(flat);
    // The two people work for the last two people on the long way down.
    CHECK(common_boss(boss, "person499500", "person499501") == "person998");
    CHECK(common_boss(boss, "person499500", "person999") == "person999");
}

TEST_CASE("task5: short texts") {
    CHECK((read_tree("1(4(3, 7), 5, 2(6))") == example()));
    CHECK((read_tree("5") == Node{5}));
    CHECK((read_tree("-12") == Node{-12}));
    CHECK((read_tree("10(-20)") == Node{10, {Node{-20}}}));
    CHECK((read_tree("0(0(0), 0)") == Node{0, {Node{0, {Node{0}}}, Node{0}}}));
}

TEST_CASE("task5: random texts") {
    tira::Random random(5);
    for (int round = 0; round < 300; round++) {
        Flat flat = random_tree(random, static_cast<int>(random.number(1, 2 + round / 8)), 1 + round % 6);
        for (int& value : flat.value) value = static_cast<int>(random.number(-1000, 1000));
        Node tree = to_nodes(flat);
        std::string text = to_text(tree);
        CAPTURE(text);
        std::string got = to_text(read_tree(text));
        REQUIRE(got == text);
    }
}

TEST_CASE("task5: a long text") {
    tira::large_input("the text of a tree with 500,000 nodes on 1,000 levels");
    tira::Random random(51);
    Node tree = to_nodes(random_tree(random, 500'000, 250));
    std::string text = to_text(tree);
    CHECK((read_tree(text) == tree));
}

namespace {
long long water_slow(int place, const std::vector<int>& next, const std::vector<int>& rain, const std::vector<int>& limit) {
    long long water = rain[place];
    for (std::size_t i = 1; i < next.size(); i++) {
        if (next[i] == place) water += std::min<long long>(limit[i], water_slow(static_cast<int>(i), next, rain, limit));
    }
    return water;
}
}  // namespace

TEST_CASE("task6: small rivers") {
    CHECK(water_at_sea({-1, 0, 1, 1}, {1, 2, 5, 3}, {0, 8, 4, 9}) == 9);
    CHECK(water_at_sea({-1}, {7}, {0}) == 7);
    CHECK(water_at_sea({-1, 0, 0}, {0, 5, 5}, {0, 5, 3}) == 8);
    CHECK(water_at_sea({-1, 0, 1, 2}, {0, 1, 1, 10}, {0, 100, 6, 5}) == 7);
}

TEST_CASE("task6: random rivers") {
    tira::Random random(6);
    for (int round = 0; round < 300; round++) {
        int n = static_cast<int>(random.number(1, 2 + round / 20));
        std::vector<int> next = random_tree(random, n, 1 + round % 6).parent;
        std::vector<int> rain = random.numbers(n, 0, 9), limit = random.numbers(n, 0, 20);
        limit[0] = 0;
        CAPTURE(next);
        CAPTURE(rain);
        CAPTURE(limit);
        REQUIRE(water_at_sea(next, rain, limit) == water_slow(0, next, rain, limit));
    }
}

TEST_CASE("task6: long rivers") {
    int n = 1'000'000;
    std::vector<int> next(n), rain(n, 1000), limit(n, 2'000'000'000);
    std::iota(next.begin(), next.end(), -1);
    limit[0] = 0;
    tira::large_input("a single river with 1,000,000 places");
    CHECK(water_at_sea(next, rain, limit) == 1'000'000'000);
    tira::large_input("1,000,000 rivers that flow directly into the sea, with 1,000,000,000 units each");
    std::ranges::fill(next, 0);
    next[0] = -1;
    std::ranges::fill(rain, 1'000'000'000);
    CHECK(water_at_sea(next, rain, limit) == 1'000'000'000'000'000);
}

namespace {
// Another method, which is not a search: ways[set][last] is the number of ways in which the guests of
// a set can sit next to each other, from the guest 0 to the guest `last`.
int seatings_other(int n, const std::vector<std::pair<int, int>>& quarrels) {
    std::vector<int> friends(n, (1 << n) - 1);
    for (auto [a, b] : quarrels) {
        friends[a] &= ~(1 << b);
        friends[b] &= ~(1 << a);
    }
    std::vector<std::vector<int>> ways(1 << n, std::vector<int>(n));
    ways[1][0] = 1;
    for (int set = 1; set < (1 << n); set++) {
        for (int last = 0; last < n; last++) {
            if (ways[set][last] == 0) continue;
            for (int guest = 1; guest < n; guest++) {
                if (!(set >> guest & 1) && (friends[last] >> guest & 1)) ways[set | 1 << guest][guest] += ways[set][last];
            }
        }
    }
    int result = 0;
    for (int last = 1; last < n; last++) result += friends[last] & 1 ? ways[(1 << n) - 1][last] : 0;
    return result;
}
}  // namespace

TEST_CASE("task7: small tables") {
    CHECK(count_seatings(4, {}) == 6);
    CHECK(count_seatings(4, {{0, 1}}) == 2);
    CHECK(count_seatings(4, {{1, 0}}) == 2);
    CHECK(count_seatings(3, {}) == 2);
    CHECK(count_seatings(3, {{1, 2}}) == 0);
    CHECK(count_seatings(5, {{0, 1}, {2, 3}}) == 8);
    CHECK(count_seatings(9, {}) == 40320);
}

TEST_CASE("task7: random quarrels") {
    tira::Random random(7);
    for (int round = 0; round < 200; round++) {
        int n = static_cast<int>(random.number(3, 4 + round / 40));
        std::vector<std::pair<int, int>> quarrels;
        for (int a = 0; a < n; a++) {
            for (int b = 0; b < a; b++) {
                if (random.number(0, 3) == 0) quarrels.push_back(random.number(0, 1) ? std::pair(a, b) : std::pair(b, a));
            }
        }
        CAPTURE(n);
        CAPTURE(quarrels);
        REQUIRE(count_seatings(n, quarrels) == seatings_other(n, quarrels));
    }
}

TEST_CASE("task7: many guests") {
    tira::large_input("14 guests, and each of them has at most five possible neighbours");
    // The guests a and b can be neighbours if b is a + 1, a + 2, or on the other side of the circle.
    std::vector<std::pair<int, int>> quarrels;
    for (int a = 0; a < 14; a++) {
        for (int b = 0; b < a; b++) {
            int distance = std::min(a - b, 14 - (a - b));
            if (distance != 1 && distance != 2 && distance != 7) quarrels.push_back({a, b});
        }
    }
    CHECK(count_seatings(14, quarrels) == seatings_other(14, quarrels));
}

namespace {
// The rows for all n from 1 to 36 for which there is one.
const std::map<int, std::vector<int>> kRows = {
    {1, {1}},
    {15, {8, 1, 15, 10, 6, 3, 13, 12, 4, 5, 11, 14, 2, 7, 9}},
    {16, {8, 1, 15, 10, 6, 3, 13, 12, 4, 5, 11, 14, 2, 7, 9, 16}},
    {17, {16, 9, 7, 2, 14, 11, 5, 4, 12, 13, 3, 6, 10, 15, 1, 8, 17}},
    {23, {2, 23, 13, 12, 4, 21, 15, 10, 6, 19, 17, 8, 1, 3, 22, 14, 11, 5, 20, 16, 9, 7, 18}},
    {25, {2, 23, 13, 12, 24, 25, 11, 14, 22, 3, 1, 8, 17, 19, 6, 10, 15, 21, 4, 5, 20, 16, 9, 7, 18}},
    {26, {2, 14, 22, 3, 13, 23, 26, 10, 6, 19, 17, 8, 1, 15, 21, 4, 12, 24, 25, 11, 5, 20, 16, 9, 7, 18}},
    {27, {1, 8, 17, 19, 6, 3, 13, 12, 24, 25, 11, 14, 22, 27, 9, 16, 20, 5, 4, 21, 15, 10, 26, 23, 2, 7, 18}},
    {28, {1, 15, 10, 26, 23, 13, 3, 6, 19, 17, 8, 28, 21, 4, 12, 24, 25, 11, 5, 20, 16, 9, 27, 22, 14, 2, 7, 18}},
    {29, {1, 24, 25, 11, 5, 4, 12, 13, 3, 6, 19, 17, 8, 28, 21, 15, 10, 26, 23, 2, 14, 22, 27, 9, 16, 20, 29, 7, 18}},
    {30, {1, 24, 25, 11, 5, 4, 12, 13, 3, 6, 30, 19, 17, 8, 28, 21, 15, 10, 26, 23, 2, 14, 22, 27, 9, 16, 20, 29, 7, 18}},
    {31, {1, 15, 10, 6, 30, 19, 17, 8, 28, 21, 4, 5, 31, 18, 7, 29, 20, 16, 9, 27, 22, 3, 13, 12, 24, 25, 11, 14, 2, 23, 26}},
    {32, {1, 8, 28, 21, 4, 32, 17, 19, 30, 6, 3, 13, 12, 24, 25, 11, 5, 31, 18, 7, 29, 20, 16, 9, 27, 22, 14, 2, 23, 26, 10, 15}},
    {33, {1, 8, 28, 21, 4, 32, 17, 19, 30, 6, 3, 13, 12, 24, 25, 11, 5, 20, 29, 7, 18, 31, 33, 16, 9, 27, 22, 14, 2, 23, 26, 10, 15}},
    {34, {1, 3, 6, 19, 30, 34, 2, 7, 18, 31, 33, 16, 9, 27, 22, 14, 11, 25, 24, 12, 13, 23, 26, 10, 15, 21, 28, 8, 17, 32, 4, 5, 20, 29}},
    {35, {1, 3, 6, 19, 30, 34, 2, 7, 18, 31, 33, 16, 9, 27, 22, 14, 11, 25, 24, 12, 13, 23, 26, 10, 15, 21, 28, 8, 17, 32, 4, 5, 20, 29, 35}},
    {36, {1, 3, 6, 10, 26, 23, 2, 7, 18, 31, 33, 16, 9, 27, 22, 14, 35, 29, 20, 5, 11, 25, 24, 12, 13, 36, 28, 8, 17, 19, 30, 34, 15, 21, 4, 32}},
};
}  // namespace

TEST_CASE("task8: short rows") {
    for (int n = 1; n <= 17; n++) {
        CAPTURE(n);
        CHECK(square_row(n) == (kRows.contains(n) ? kRows.at(n) : std::vector<int>{}));
    }
}

TEST_CASE("task8: long rows") {
    tira::large_input("the numbers from 1 to n, for all n from 18 to 36");
    for (int n = 18; n <= 36; n++) {
        CAPTURE(n);
        CHECK(square_row(n) == (kRows.contains(n) ? kRows.at(n) : std::vector<int>{}));
    }
}
