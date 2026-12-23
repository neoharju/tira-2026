// The tests of week 12. To run the tests of one task: ./w12_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <bit>
#include <climits>
#include <format>
#include <memory>
#include <string>
#include <utility>
#include <vector>

using namespace w12;

namespace {

int number(tira::Random& random, int low, int high) {
    return static_cast<int>(random.number(low, high));
}

// All values of a tree from the left to the right.
void collect(const Node* node, std::vector<int>& values) {
    if (node != nullptr) {
        collect(node->left.get(), values);
        values.push_back(node->value);
        collect(node->right.get(), values);
    }
}

std::vector<int> values_of(const std::unique_ptr<Node>& root) {
    std::vector<int> values;
    collect(root.get(), values);
    return values;
}

int height_of(const Node* node) {
    if (node == nullptr) {
        return -1;
    }
    return 1 + std::max(height_of(node->left.get()), height_of(node->right.get()));
}

// Adds x to a search tree without balancing it.
void add(std::unique_ptr<Node>& node, int x) {
    if (node == nullptr) {
        node = std::make_unique<Node>(x);
    } else if (x != node->value) {
        add(x < node->value ? node->left : node->right, x);
    }
}

std::unique_ptr<Node> random_tree(tira::Random& random, int n, int low, int high) {
    std::unique_ptr<Node> root;
    for (int x : random.numbers(static_cast<std::size_t>(n), low, high)) {
        add(root, x);
    }
    return root;
}

// A low search tree with the numbers low, low + step, low + 2 * step, and so on. It has 2^levels - 1 nodes.
std::unique_ptr<Node> full_tree(int levels, int low, int step) {
    if (levels == 0) {
        return nullptr;
    }
    int smaller = (1 << (levels - 1)) - 1;
    std::unique_ptr<Node> node = std::make_unique<Node>(low + smaller * step);
    node->left = full_tree(levels - 1, low, step);
    node->right = full_tree(levels - 1, low + (smaller + 1) * step, step);
    return node;
}

}  // namespace

namespace {
// The open orders in two simple lists. Each share has its own place in the list.
struct SlowExchange {
    std::vector<int> buyers = {};
    std::vector<int> sellers = {};

    long long buy(int price, int count) {
        long long sum = 0;
        for (int i = 0; i < count; i++) {
            auto cheapest = std::min_element(sellers.begin(), sellers.end());
            if (cheapest != sellers.end() && *cheapest <= price) {
                sum += *cheapest;
                sellers.erase(cheapest);
            } else {
                buyers.push_back(price);
            }
        }
        return sum;
    }

    long long sell(int price, int count) {
        long long sum = 0;
        for (int i = 0; i < count; i++) {
            auto highest = std::max_element(buyers.begin(), buyers.end());
            if (highest != buyers.end() && *highest >= price) {
                sum += *highest;
                buyers.erase(highest);
            } else {
                sellers.push_back(price);
            }
        }
        return sum;
    }
};
}  // namespace

TEST_CASE("task1: a few orders") {
    Exchange exchange;
    CHECK(exchange.sell(10, 5) == 0);
    CHECK(exchange.sell(12, 5) == 0);
    CHECK(exchange.buy(11, 8) == 50);
    CHECK(exchange.sell(9, 2) == 22);
    CHECK(exchange.buy(12, 1) == 12);
    CHECK(exchange.sell(1, 10) == 11);
    CHECK(exchange.buy(5, 3) == 3);
    CHECK(exchange.buy(20, 20) == 6 + 4 * 12);
}

TEST_CASE("task1: large numbers") {
    Exchange exchange;
    CHECK(exchange.sell(1'000'000'000, 1'000'000'000) == 0);
    CHECK(exchange.sell(1'000'000'000, 1'000'000'000) == 0);
    CHECK(exchange.sell(1'000'000'000, 1'000'000'000) == 0);
    CHECK(exchange.buy(999'999'999, 1'000'000'000) == 0);
    CHECK(exchange.buy(1'000'000'000, 1'000'000'000) == 1'000'000'000'000'000'000);
    CHECK(exchange.buy(1'000'000'000, 1'000'000'000) == 1'000'000'000'000'000'000);
    CHECK(exchange.buy(1'000'000'000, 1'000'000'000) == 1'000'000'000'000'000'000);
    CHECK(exchange.buy(1'000'000'000, 1) == 0);
    CHECK(exchange.sell(1, 2) == 1'999'999'999);
}

TEST_CASE("task1: random orders") {
    tira::Random random(1);
    for (int round = 0; round < 500; round++) {
        Exchange exchange;
        SlowExchange slow;
        int highest = 2 + round / 20;
        std::string calls;
        for (int i = 0; i < 2 + round / 10; i++) {
            int price = number(random, 1, highest);
            int count = number(random, 1, 4);
            bool buys = random.number(0, 1) == 1;
            calls += std::format("{}({}, {}) ", buys ? "buy" : "sell", price, count);
            CAPTURE(calls);
            if (buys) {
                REQUIRE(exchange.buy(price, count) == slow.buy(price, count));
            } else {
                REQUIRE(exchange.sell(price, count) == slow.sell(price, count));
            }
        }
    }
}

TEST_CASE("task1: many open orders") {
    tira::large_input("200,000 orders, and 100,000 of them are open at the same time");
    tira::Random random(2);
    Exchange exchange;
    bool nobody_pays = true;
    for (int price : random.permutation(100'000, 1'000'000)) {
        nobody_pays = nobody_pays && exchange.sell(price, 2) == 0;
    }
    CHECK(nobody_pays);
    long long wrong = 0;
    for (int i = 0; i < 50'000; i++) {
        wrong += exchange.buy(2'000'000, 1) != 1'000'000 + i / 2;
        wrong += exchange.buy(1000 + i, 1) != 0;
    }
    CHECK(wrong == 0);
    // One order that gets all of the shares that are still for sale: two for each price from 1,025,000 to 1,099,999.
    CHECK(exchange.buy(2'000'000, 1'000'000) == 2 * (1'025'000LL + 1'099'999) * 75'000 / 2);
    CHECK(exchange.sell(1, 1) == 2'000'000);
}

TEST_CASE("task2: a few pieces") {
    Download download;
    CHECK(download.received() == 0);
    CHECK(download.first_missing(0) == 0);
    CHECK(download.first_missing(7) == 7);
    download.add(0, 100);
    download.add(200, 300);
    download.add(250, 400);
    CHECK(download.received() == 300);
    CHECK(download.first_missing(0) == 100);
    CHECK(download.first_missing(50) == 100);
    CHECK(download.first_missing(100) == 100);
    CHECK(download.first_missing(199) == 199);
    CHECK(download.first_missing(200) == 400);
    CHECK(download.first_missing(399) == 400);
    // Exactly the missing part, and then the same bytes once more.
    download.add(100, 200);
    CHECK(download.received() == 400);
    CHECK(download.first_missing(0) == 400);
    download.add(150, 160);
    CHECK(download.received() == 400);
    CHECK(download.first_missing(155) == 400);
}

TEST_CASE("task2: a very large file") {
    const long long size = 1'000'000'000'000'000'000;
    Download download;
    download.add(size - 1, size);
    CHECK(download.received() == 1);
    CHECK(download.first_missing(size - 1) == size);
    download.add(0, size / 2);
    CHECK(download.received() == size / 2 + 1);
    CHECK(download.first_missing(12345) == size / 2);
    download.add(1, size);
    CHECK(download.received() == size);
    CHECK(download.first_missing(0) == size);
}

TEST_CASE("task2: random pieces") {
    tira::Random random(3);
    for (int round = 0; round < 500; round++) {
        const int size = 4 + round / 5;
        std::vector<bool> has(static_cast<std::size_t>(size) + 1);
        Download download;
        std::string calls;
        for (int i = 0; i < 1 + round / 20; i++) {
            int begin = number(random, 0, size - 1);
            int end = number(random, begin + 1, std::min(size, begin + 1 + size / 3));
            calls += std::format("add({}, {}) ", begin, end);
            CAPTURE(calls);
            download.add(begin, end);
            std::fill(has.begin() + begin, has.begin() + end, true);
            REQUIRE(download.received() == std::count(has.begin(), has.end(), true));
            int position = number(random, 0, size);
            CAPTURE(position);
            REQUIRE(download.first_missing(position) == std::find(has.begin() + position, has.end(), false) - has.begin());
        }
    }
}

TEST_CASE("task2: many pieces") {
    tira::large_input("60,000 pieces that don't touch each other, and 140,000 other calls");
    tira::Random random(4);
    Download download;
    std::vector<int> order = random.permutation(60'000);
    for (int i : order) {
        download.add(1000LL * i, 1000LL * i + 10);
    }
    CHECK(download.received() == 600'000);
    long long wrong = 0;
    for (int i : order) {
        wrong += download.first_missing(1000LL * i + 3) != 1000LL * i + 10;
        wrong += download.received() != 600'000;
    }
    CHECK(wrong == 0);
    // One large piece takes the place of the first 50,000. After this, the others grow together with it one by one.
    download.add(0, 50'000'000);
    CHECK(download.received() == 50'100'000);
    CHECK(download.first_missing(10) == 50'000'010);
    for (int i = 50'000; i < 60'000; i++) {
        download.add(1000LL * i + 10, 1000LL * i + 1000);
        wrong += download.first_missing(0) != (i + 1 < 60'000 ? 1000LL * i + 1010 : 60'000'000);
    }
    CHECK(wrong == 0);
    CHECK(download.received() == 60'000'000);
}

namespace {
// Compares each node with all nodes below it.
bool is_search_tree_slow(const Node* node) {
    if (node == nullptr) {
        return true;
    }
    std::vector<int> smaller;
    std::vector<int> larger;
    collect(node->left.get(), smaller);
    collect(node->right.get(), larger);
    return std::all_of(smaller.begin(), smaller.end(), [&](int x) { return x < node->value; }) &&
           std::all_of(larger.begin(), larger.end(), [&](int x) { return x > node->value; }) &&
           is_search_tree_slow(node->left.get()) && is_search_tree_slow(node->right.get());
}

// A node of the tree that has been chosen at random.
Node* random_node(tira::Random& random, Node* node) {
    while (random.number(0, 3) > 0) {
        Node* child = random.number(0, 1) == 1 ? node->left.get() : node->right.get();
        if (child == nullptr) {
            break;
        }
        node = child;
    }
    return node;
}
}  // namespace

TEST_CASE("task3: small trees") {
    CHECK(is_search_tree(nullptr));
    for (std::string good : {"7", "5(3,8)", "5(3(2,),8(7,9))", "1(,2(,3(,4)))", "4(3(2(1,),),)", "3(1(,2),)"}) {
        CAPTURE(good);
        CHECK(is_search_tree(read_tree(good).get()));
    }
    for (std::string bad : {"5(8,3)", "5(5,8)", "5(3,5)", "2(1,3(,3))", "1(2,)", "4(3(2(5,),),)"}) {
        CAPTURE(bad);
        CHECK_FALSE(is_search_tree(read_tree(bad).get()));
    }
}

TEST_CASE("task3: the smallest and the largest number") {
    std::unique_ptr<Node> root = std::make_unique<Node>(0);
    root->left = std::make_unique<Node>(INT_MIN);
    root->right = std::make_unique<Node>(INT_MAX);
    CHECK(is_search_tree(root.get()));
    root->left->left = std::make_unique<Node>(INT_MIN);
    CHECK_FALSE(is_search_tree(root.get()));
    root->left->left = nullptr;
    root->right->right = std::make_unique<Node>(INT_MIN);
    CHECK_FALSE(is_search_tree(root.get()));
    CHECK(is_search_tree(std::make_unique<Node>(INT_MIN).get()));
    CHECK(is_search_tree(std::make_unique<Node>(INT_MAX).get()));
}

TEST_CASE("task3: random trees") {
    tira::Random random(5);
    int good = 0;
    for (int round = 0; round < 2000; round++) {
        int n = 1 + round / 100;
        std::unique_ptr<Node> root = random_tree(random, n, 1, 2 * n);
        if (random.number(0, 2) > 0) {
            random_node(random, root.get())->value += number(random, -2, 2);
        }
        CAPTURE(to_text(root.get()));
        bool result = is_search_tree_slow(root.get());
        good += result;
        REQUIRE(is_search_tree(root.get()) == result);
    }
    CHECK(good > 500);
}

TEST_CASE("task3: a large tree") {
    tira::large_input("a tree with about 1,000,000 nodes and the height 984");
    // The tree has a full part at the top, and there are 1024 long paths below it.
    std::unique_ptr<Node> root = full_tree(10, 1000, 1000);
    std::vector<Node*> ends;
    std::vector<Node*> stack = {root.get()};
    while (!stack.empty()) {
        Node* node = stack.back();
        stack.pop_back();
        if (node->left == nullptr) {
            ends.push_back(node);
        } else {
            stack.push_back(node->left.get());
            stack.push_back(node->right.get());
        }
    }
    for (Node* end : ends) {
        Node* left = end;
        Node* right = end;
        for (int i = 1; i < 976; i++) {
            left->left = std::make_unique<Node>(end->value - i);
            left = left->left.get();
            right->right = std::make_unique<Node>(end->value + i);
            right = right->right.get();
        }
    }
    CHECK(is_search_tree(root.get()));
    // The last node of one path belongs to another part of the tree now.
    Node* last = ends[300];
    while (last->right != nullptr) {
        last = last->right.get();
    }
    last->value += 1000;
    CHECK_FALSE(is_search_tree(root.get()));
}

TEST_CASE("task4: small trees") {
    std::unique_ptr<Node> root = read_tree("5(3(2,),8(7,9))");
    CHECK(between(root.get(), 3, 8) == std::vector<int>{3, 5, 7, 8});
    CHECK(between(root.get(), 4, 6) == std::vector<int>{5});
    CHECK(between(root.get(), 6, 6) == std::vector<int>{});
    CHECK(between(root.get(), 7, 7) == std::vector<int>{7});
    CHECK(between(root.get(), 1, 2) == std::vector<int>{2});
    CHECK(between(root.get(), 10, 20) == std::vector<int>{});
    CHECK(between(root.get(), INT_MIN, INT_MAX) == std::vector<int>{2, 3, 5, 7, 8, 9});
    CHECK(between(nullptr, 1, 10) == std::vector<int>{});
}

TEST_CASE("task4: random trees") {
    tira::Random random(6);
    for (int round = 0; round < 1000; round++) {
        int n = round / 20;
        std::unique_ptr<Node> root = random_tree(random, n, 0, 2 * n + 2);
        int low = number(random, -1, 2 * n + 3);
        int high = number(random, low, 2 * n + 4);
        std::vector<int> result = values_of(root);
        std::erase_if(result, [&](int x) { return x < low || x > high; });
        CAPTURE(to_text(root.get()));
        CAPTURE(low);
        CAPTURE(high);
        REQUIRE(between(root.get(), low, high) == result);
    }
}

TEST_CASE("task4: a large tree") {
    tira::large_input("a tree with 1,048,575 nodes, and 100,000 short parts of it");
    std::unique_ptr<Node> root = full_tree(20, 0, 2);  // the numbers 0, 2, 4, ..., 2,097,148
    tira::Random random(7);
    long long wrong = 0;
    for (int i = 0; i < 100'000; i++) {
        int middle = 2 * number(random, 5, 1'048'560);
        std::vector<int> result = between(root.get(), middle - 3, middle + 3);
        wrong += result != std::vector<int>{middle - 2, middle, middle + 2};
    }
    CHECK(wrong == 0);
    CHECK(between(root.get(), 1, 2'097'149).size() == 1'048'574);
}

TEST_CASE("task5: small trees") {
    std::unique_ptr<Node> empty;
    CHECK_FALSE(erase(empty, 5));
    CHECK(empty == nullptr);

    std::unique_ptr<Node> one = read_tree("5");
    CHECK_FALSE(erase(one, 4));
    CHECK(to_text(one.get()) == "5");
    CHECK(erase(one, 5));
    CHECK(one == nullptr);

    // Nodes with no child and with one child.
    std::unique_ptr<Node> root = read_tree("5(3(2,4),8(,9))");
    CHECK(erase(root, 2));
    CHECK(to_text(root.get()) == "5(3(,4),8(,9))");
    CHECK_FALSE(erase(root, 2));
    CHECK(erase(root, 3));
    CHECK(to_text(root.get()) == "5(4,8(,9))");
    CHECK(erase(root, 8));
    CHECK(to_text(root.get()) == "5(4,9)");
}

TEST_CASE("task5: all nodes of some trees") {
    // If a node has two children, there's more than one right answer. The tests only look at the elements,
    // at their order and at the height.
    for (std::string text : {"5(3(2,4),8(7,9))", "5(3,8(,9))", "5(3,9(8(7(6,),),))", "2(1,3)", "2(1,)", "1(,2)", "6(3(1(,2),5(4,)),9(7(,8),))"}) {
        for (int x : values_of(read_tree(text))) {
            std::unique_ptr<Node> root = read_tree(text);
            std::vector<int> values = values_of(root);
            std::erase(values, x);
            CAPTURE(text);
            CAPTURE(x);
            CHECK(erase(root, x));
            CAPTURE(to_text(root.get()));
            CHECK(values_of(root) == values);
            CHECK(height_of(root.get()) <= height_of(read_tree(text).get()));
        }
    }
}

TEST_CASE("task5: random trees") {
    tira::Random random(8);
    for (int round = 0; round < 500; round++) {
        int n = 1 + round / 10;
        std::unique_ptr<Node> root = random_tree(random, n, 1, 2 * n);
        std::vector<int> values = values_of(root);
        for (int i = 0; i < n; i++) {
            int x = number(random, 1, 2 * n);
            std::string before = to_text(root.get());
            int height = height_of(root.get());
            CAPTURE(before);
            CAPTURE(x);
            REQUIRE(erase(root, x) == (std::erase(values, x) == 1));
            CAPTURE(to_text(root.get()));
            REQUIRE(values_of(root) == values);
            REQUIRE(height_of(root.get()) <= height);
        }
    }
}

TEST_CASE("task5: a large tree") {
    tira::large_input("a tree with 524,287 nodes, from which 200,000 are removed");
    std::unique_ptr<Node> root = full_tree(19, 0, 1);
    std::vector<bool> has(524'287, true);
    tira::Random random(9);
    long long wrong = 0;
    for (int i = 0; i < 200'000; i++) {
        std::size_t x = static_cast<std::size_t>(number(random, 0, 524'286));
        wrong += erase(root, static_cast<int>(x)) != has[x];
        has[x] = false;
    }
    CHECK(wrong == 0);
    std::vector<int> values;
    for (std::size_t x = 0; x < has.size(); x++) {
        if (has[x]) values.push_back(static_cast<int>(x));
    }
    CHECK((values_of(root) == values));
    CHECK(height_of(root.get()) <= 18);
}

TEST_CASE("task6: lists of every length up to 300") {
    CHECK(balanced_tree({}) == nullptr);
    tira::Random random(10);
    for (int n = 1; n <= 300; n++) {
        std::vector<int> numbers;
        int x = number(random, -1000, 0);
        for (int i = 0; i < n; i++) {
            x += number(random, 1, 5);
            numbers.push_back(x);
        }
        CAPTURE(numbers);
        std::unique_ptr<Node> root = balanced_tree(numbers);
        REQUIRE(root != nullptr);
        CAPTURE(to_text(root.get()));
        REQUIRE(values_of(root) == numbers);
        // With the height h, a tree has room for at most 2^(h + 1) - 1 nodes.
        REQUIRE(height_of(root.get()) == std::bit_width(static_cast<unsigned int>(n)) - 1);
    }
}

TEST_CASE("task6: a long list") {
    tira::large_input("1,000,000 numbers");
    const int n = 1'000'000;
    std::vector<int> numbers(n);
    for (int i = 0; i < n; i++) {
        numbers[static_cast<std::size_t>(i)] = 3 * i - 1'500'000;
    }
    std::unique_ptr<Node> root;
    tira::Memory memory = tira::memory_of([&] { root = balanced_tree(numbers); });
    CHECK((values_of(root) == numbers));
    CHECK(height_of(root.get()) == 19);
    // The nodes need 24 bytes each. If your code copies parts of the list, each number is copied about 20 times,
    // so this takes O(n log n) time and more memory.
    CHECK(memory.total <= 40 * n);
}

TEST_CASE("task7: a few players") {
    Ranking ranking;
    ranking.set_score("Uolevi", 100);
    CHECK(ranking.place("Uolevi") == 1);
    CHECK(ranking.player(1) == "Uolevi");
    ranking.set_score("Maija", 250);
    ranking.set_score("Aapeli", 100);
    ranking.set_score("Kaaleppi", -5);
    CHECK(ranking.place("Maija") == 1);
    CHECK(ranking.place("Aapeli") == 2);
    CHECK(ranking.place("Uolevi") == 3);
    CHECK(ranking.place("Kaaleppi") == 4);
    CHECK(ranking.player(4) == "Kaaleppi");
    ranking.set_score("Kaaleppi", 251);
    ranking.set_score("Maija", 100);
    CHECK(ranking.player(1) == "Kaaleppi");
    CHECK(ranking.player(2) == "Aapeli");
    CHECK(ranking.player(3) == "Maija");
    CHECK(ranking.player(4) == "Uolevi");
    ranking.set_score("Uolevi", 100);
    CHECK(ranking.place("Uolevi") == 4);
    ranking.set_score("Aapeli", -1'000'000'000);
    ranking.set_score("Uolevi", 1'000'000'000);
    CHECK(ranking.place("Aapeli") == 4);
    CHECK(ranking.place("Uolevi") == 1);
}

TEST_CASE("task7: random changes") {
    tira::Random random(11);
    for (int round = 0; round < 300; round++) {
        Ranking ranking;
        std::vector<std::pair<int, std::string>> players;  // the score with a minus sign, and the name
        std::string calls;
        for (int i = 0; i < 1 + round / 3; i++) {
            std::string name = random.text(1 + static_cast<std::size_t>(round) / 150, "abcdefgh");
            int score = number(random, 0, 1 + round / 10);
            calls += std::format("set_score({}, {}) ", name, score);
            std::erase_if(players, [&](const auto& player) { return player.second == name; });
            players.push_back({-score, name});
            std::sort(players.begin(), players.end());
            CAPTURE(calls);
            ranking.set_score(name, score);
            int place = number(random, 1, static_cast<int>(players.size()));
            CAPTURE(place);
            const std::string& expected = players[static_cast<std::size_t>(place) - 1].second;
            REQUIRE(ranking.player(place) == expected);
            REQUIRE(ranking.place(expected) == place);
        }
    }
}

TEST_CASE("task7: many players") {
    tira::large_input("30,000 players, whose scores arrive in order, and 120,000 calls");
    const int n = 30'000;
    std::vector<std::string> names;
    for (int i = 0; i < n; i++) {
        names.push_back(std::format("player {:05}", i));
    }
    Ranking ranking;
    for (int i = 0; i < n; i++) {
        ranking.set_score(names[static_cast<std::size_t>(i)], i);
    }
    CHECK(ranking.place(names[0]) == n);
    CHECK(ranking.player(n / 2) == names[static_cast<std::size_t>(n / 2)]);
    // Each player overtakes all others.
    long long wrong = 0;
    for (int i = 0; i < n; i++) {
        const std::string& name = names[static_cast<std::size_t>(i)];
        ranking.set_score(name, n + i);
        wrong += ranking.place(name) != 1;
        wrong += ranking.player(i + 1) != names[0];
    }
    CHECK(wrong == 0);
    CHECK(ranking.player(n) == names[0]);
}

TEST_CASE("task8: a few ships") {
    CHECK(closest({{0, 0}, {3, 4}}) == 25);
    CHECK(closest({{3, 4}, {0, 0}, {3, 5}}) == 1);
    CHECK(closest({{7, 7}, {1, 2}, {7, 7}}) == 0);
    CHECK(closest({{0, 0}, {10, 0}, {20, 1}, {30, 3}}) == 100);
    CHECK(closest({{0, 0}, {0, 10}, {1, 20}, {3, 30}}) == 100);
    CHECK(closest({{-1'000'000'000, -1'000'000'000}, {1'000'000'000, 1'000'000'000}}) == 8'000'000'000'000'000'000);
}

TEST_CASE("task8: random ships") {
    tira::Random random(12);
    for (int round = 0; round < 1000; round++) {
        int size = 3 + round * round / 500;
        std::vector<Ship> ships;
        std::vector<std::pair<int, int>> positions;
        long long best = LLONG_MAX;
        for (int i = 0; i < 2 + round / 20; i++) {
            Ship ship = {number(random, -size, size), number(random, -size, size)};
            for (const Ship& other : ships) {
                long long x = ship.x - other.x;
                long long y = ship.y - other.y;
                best = std::min(best, x * x + y * y);
            }
            ships.push_back(ship);
            positions.push_back({ship.x, ship.y});
        }
        CAPTURE(positions);
        REQUIRE(closest(ships) == best);
    }
}

TEST_CASE("task8: many ships") {
    tira::large_input("100,000 ships in a grid, in a column and in a row");
    tira::Random random(13);
    std::vector<Ship> grid;
    for (int i : random.permutation(100'000)) {
        grid.push_back({i % 400 * 1000 + i % 7, i / 400 * 1000 + i % 3});
    }
    grid.push_back({150'400, 90'200});
    // The closest place in the grid is the one with i = 90 * 400 + 150 = 36,150, and it's at (150,002, 90,000).
    CHECK(closest(grid) == 398LL * 398 + 200 * 200);

    std::vector<Ship> column;
    std::vector<Ship> row;
    for (int i : random.permutation(100'000)) {
        int place = i * 20'000 - 1'000'000'000 + (i == 77'777 ? 1 : 0);
        column.push_back({5, place});
        row.push_back({place, 5});
    }
    CHECK(closest(column) == 19'999LL * 19'999);
    CHECK(closest(row) == 19'999LL * 19'999);
}
