// The tests of week 11. To run the tests of one task: ./w11_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <utility>
#include <vector>

using namespace w11;

namespace {

int number(tira::Random& random, int low, int high) {
    return static_cast<int>(random.number(low, high));
}

}  // namespace

namespace {
// Plays a random game with a simple list for the body, and writes down the apples and the moves.
struct Game {
    int height;
    int width;
    std::vector<std::pair<int, int>> apples = {};
    std::string moves = {};
    std::vector<std::pair<int, int>> body = {{0, 0}};  // the head is at the end
    bool over = false;

    bool is_body(std::pair<int, int> square, std::size_t first) const {
        return std::find(body.begin() + static_cast<std::ptrdiff_t>(first), body.end(), square) != body.end();
    }

    std::pair<int, int> target(char move) const {
        auto [y, x] = body.back();
        if (move == 'U') return {y - 1, x};
        if (move == 'D') return {y + 1, x};
        if (move == 'L') return {y, x - 1};
        return {y, x + 1};
    }

    bool is_safe(char move) const {
        auto [y, x] = target(move);
        bool eats = !apples.empty() && apples.back() == std::pair(y, x);
        return y >= 0 && y < height && x >= 0 && x < width && !is_body({y, x}, eats ? 0 : 1);
    }

    void add_apple(tira::Random& random) {
        std::vector<std::pair<int, int>> free;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                if (!is_body({y, x}, 0)) free.push_back({y, x});
            }
        }
        if (!free.empty()) apples.push_back(free[random.number(0, static_cast<int>(free.size()) - 1)]);
    }

    void play(tira::Random& random, int count) {
        add_apple(random);
        for (int i = 0; i < count; i++) {
            char move = random.text(1, "UDLR")[0];
            for (int again = 0; again < 5 && !is_safe(move); again++) move = random.text(1, "UDLR")[0];
            moves += move;
            if (over) continue;
            if (!is_safe(move)) {
                over = true;
                continue;
            }
            bool eats = !apples.empty() && target(move) == apples.back();
            body.push_back(target(move));
            if (eats) add_apple(random);
            else body.erase(body.begin());
        }
    }
};

std::vector<Square> to_squares(const std::vector<std::pair<int, int>>& pairs) {
    std::vector<Square> squares;
    for (auto [y, x] : pairs) squares.push_back({y, x});
    return squares;
}
}  // namespace

TEST_CASE("task1: short games") {
    CHECK(play_snake(3, 3, {}, "") == 1);
    CHECK(play_snake(3, 3, {{0, 1}}, "U") == 1);
    CHECK(play_snake(3, 3, {{0, 1}}, "R") == 2);
    CHECK(play_snake(1, 4, {{0, 1}, {0, 2}, {0, 3}}, "RRR") == 4);
    CHECK(play_snake(1, 4, {{0, 1}, {0, 2}, {0, 3}}, "RRRR") == 4);
    // The head may go to the square that the end of the body is leaving.
    CHECK(play_snake(2, 2, {{0, 1}, {1, 1}, {1, 0}}, "RDLURDLU") == 4);
    // The snake with the length 5 runs into its own body at the last U, so it doesn't get the last apple.
    CHECK(play_snake(3, 3, {{0, 1}, {0, 2}, {1, 2}, {1, 1}, {1, 0}}, "RRDL") == 5);
    CHECK(play_snake(3, 3, {{0, 1}, {0, 2}, {1, 2}, {1, 1}, {1, 0}}, "RRDLUDL") == 5);
}

TEST_CASE("task1: random games") {
    tira::Random random(1);
    for (int round = 0; round < 400; round++) {
        Game game = {number(random, 1, 2 + round / 80), number(random, 1, 2 + round / 80)};
        game.play(random, 2 + round / 4);
        CAPTURE(game.height);
        CAPTURE(game.width);
        CAPTURE(game.apples);
        CAPTURE(game.moves);
        REQUIRE(play_snake(game.height, game.width, to_squares(game.apples), game.moves) == static_cast<int>(game.body.size()));
    }
}

TEST_CASE("task1: a long game") {
    tira::large_input("a board with 1000 rows and 1000 columns, and a snake that becomes 200,001 squares long");
    std::vector<Square> apples;
    std::string moves;
    for (int y = 0; y < 1000; y++) {
        for (int i = 0; i < 1000; i++) {
            if (y < 200) apples.push_back({y, y % 2 == 0 ? i : 999 - i});
            if (i > 0) moves += y % 2 == 0 ? 'R' : 'L';
        }
        if (y < 999) moves += 'D';
    }
    apples.erase(apples.begin());
    apples.push_back({200, 0});
    CHECK(play_snake(1000, 1000, apples, moves) == 200'001);
}

namespace {
long long largest_poster_slow(const std::vector<int>& heights) {
    long long best = 0;
    for (std::size_t first = 0; first < heights.size(); first++) {
        long long lowest = heights[first];
        for (std::size_t last = first; last < heights.size(); last++) {
            lowest = std::min<long long>(lowest, heights[last]);
            best = std::max(best, lowest * static_cast<long long>(last - first + 1));
        }
    }
    return best;
}
}  // namespace

TEST_CASE("task2: a few houses") {
    CHECK(largest_poster({2, 4, 3, 5, 1}) == 9);
    CHECK(largest_poster({7}) == 7);
    CHECK(largest_poster({2, 2, 2}) == 6);
    CHECK(largest_poster({1, 2, 3, 4, 5}) == 9);
    CHECK(largest_poster({5, 4, 3, 2, 1}) == 9);
    CHECK(largest_poster({3, 1, 3}) == 3);
    CHECK(largest_poster({}) == 0);
}

TEST_CASE("task2: random houses") {
    tira::Random random(2);
    for (int round = 0; round < 500; round++) {
        std::vector<int> heights = random.numbers(number(random, 1, 2 + round / 20), 1, 3 + round / 20);
        CAPTURE(heights);
        REQUIRE(largest_poster(heights) == largest_poster_slow(heights));
    }
}

TEST_CASE("task2: 1,000,000 houses") {
    tira::large_input("1,000,000 houses with the height 1,000,000,000");
    CHECK(largest_poster(std::vector<int>(1'000'000, 1'000'000'000)) == 1'000'000'000'000'000);
    tira::large_input("1,000,000 houses that become higher and then lower");
    std::vector<int> heights;
    for (int i = 0; i < 1'000'000; i++) heights.push_back(std::min(i, 999'999 - i) + 1);
    // A poster with the height h is 1,000,002 - 2h metres wide.
    CHECK(largest_poster(heights) == 125'000'500'000);
}

namespace {
using Pairs = std::vector<std::pair<int, int>>;

std::vector<Customer> to_customers(const Pairs& pairs) {
    std::vector<Customer> customers;
    for (auto [comes, minutes] : pairs) customers.push_back({comes, minutes});
    return customers;
}

// Goes from minute to minute.
long long total_waiting_slow(const Pairs& customers, int checkouts) {
    std::vector<int> busy(checkouts);  // how many minutes each checkout is still busy
    long long sum = 0;
    std::size_t next = 0;
    for (int time = 0; next < customers.size(); time++) {
        for (int& minutes : busy) {
            if (minutes == 0 && next < customers.size() && customers[next].first <= time) {
                sum += time - customers[next].first;
                minutes = customers[next].second;
                next++;
            }
        }
        for (int& minutes : busy) minutes = std::max(0, minutes - 1);
    }
    return sum;
}

long long total_waiting_set(const Pairs& customers, int checkouts) {
    std::multiset<long long> free_at;
    for (int i = 0; i < checkouts; i++) free_at.insert(0);
    long long sum = 0;
    for (auto [comes, minutes] : customers) {
        long long begin = std::max<long long>(comes, *free_at.begin());
        free_at.erase(free_at.begin());
        free_at.insert(begin + minutes);
        sum += begin - comes;
    }
    return sum;
}

Pairs random_customers(tira::Random& random, int n, int last, int most) {
    Pairs customers;
    for (int i = 0; i < n; i++) customers.push_back({number(random, 0, last), number(random, 1, most)});
    std::ranges::stable_sort(customers, {}, &std::pair<int, int>::first);
    return customers;
}
}  // namespace

TEST_CASE("task3: a few customers") {
    CHECK(total_waiting({{0, 10}, {1, 5}, {2, 3}, {4, 2}}, 2) == 9);
    CHECK(total_waiting({}, 3) == 0);
    CHECK(total_waiting({{5, 1}}, 1) == 0);
    CHECK(total_waiting({{0, 3}, {0, 3}, {0, 3}}, 1) == 9);
    CHECK(total_waiting({{0, 3}, {0, 3}, {0, 3}}, 3) == 0);
    CHECK(total_waiting({{0, 3}, {3, 3}, {100, 5}, {101, 1}}, 1) == 4);
}

TEST_CASE("task3: random customers") {
    tira::Random random(3);
    for (int round = 0; round < 400; round++) {
        Pairs customers = random_customers(random, number(random, 1, 2 + round / 20), 5 + round / 10, 8);
        int checkouts = number(random, 1, 1 + round / 60);
        CAPTURE(customers);
        CAPTURE(checkouts);
        REQUIRE(total_waiting(to_customers(customers), checkouts) == total_waiting_slow(customers, checkouts));
    }
}

TEST_CASE("task3: many customers") {
    tira::large_input("200,000 customers and 100,000 checkouts");
    tira::Random random(33);
    Pairs customers = random_customers(random, 200'000, 300, 1000);
    CHECK(total_waiting(to_customers(customers), 100'000) == total_waiting_set(customers, 100'000));
    tira::large_input("200,000 customers and one checkout");
    CHECK(total_waiting(std::vector<Customer>(200'000, {0, 1000}), 1) == 19'999'900'000'000);
}

namespace {
// Tries all pairs of pieces that can be glued together.
long long cheapest_cuts_slow(std::vector<long long> pieces) {
    if (pieces.size() == 1) return 0;
    long long best = -1;
    for (std::size_t a = 0; a < pieces.size(); a++) {
        for (std::size_t b = a + 1; b < pieces.size(); b++) {
            std::vector<long long> rest;
            for (std::size_t i = 0; i < pieces.size(); i++) {
                if (i != a && i != b) rest.push_back(pieces[i]);
            }
            rest.push_back(pieces[a] + pieces[b]);
            long long price = pieces[a] + pieces[b] + cheapest_cuts_slow(rest);
            if (best == -1 || price < best) best = price;
        }
    }
    return best;
}

// The glued pieces are created in the order of their lengths, so two sorted lists are enough.
long long cheapest_cuts_sorted(std::vector<int> lengths) {
    std::ranges::sort(lengths);
    std::vector<long long> glued;
    std::size_t i = 0;
    std::size_t j = 0;
    auto smallest = [&]() -> long long {
        if (j == glued.size() || (i < lengths.size() && lengths[i] <= glued[j])) return lengths[i++];
        return glued[j++];
    };
    long long price = 0;
    for (std::size_t cut = 1; cut < lengths.size(); cut++) {
        long long a = smallest();
        long long b = smallest();
        glued.push_back(a + b);
        price += a + b;
    }
    return price;
}
}  // namespace

TEST_CASE("task4: a few pieces") {
    CHECK(cheapest_cuts({4, 2, 7, 3}) == 30);
    CHECK(cheapest_cuts({5}) == 0);
    CHECK(cheapest_cuts({5, 3}) == 8);
    CHECK(cheapest_cuts({1, 1, 1, 1}) == 8);
    CHECK(cheapest_cuts({1, 2, 4, 8}) == 25);
}

TEST_CASE("task4: random pieces") {
    tira::Random random(4);
    for (int round = 0; round < 200; round++) {
        std::vector<int> lengths = random.numbers(number(random, 1, 2 + round / 50), 1, 3 + round / 5);
        CAPTURE(lengths);
        REQUIRE(cheapest_cuts(lengths) == cheapest_cuts_slow({lengths.begin(), lengths.end()}));
    }
}

TEST_CASE("task4: many pieces") {
    tira::large_input("200,000 pieces");
    tira::Random random(44);
    std::vector<int> lengths = random.numbers(200'000, 1, 1'000'000);
    CHECK(cheapest_cuts(lengths) == cheapest_cuts_sorted(lengths));
    CHECK(cheapest_cuts(std::vector<int>(131'072, 1)) == 2'228'224);
}

namespace {
// The patients who are waiting, with their urgency.
class SimpleRoom {
public:
    void set(int patient, int urgency) { waiting_[patient] = urgency; }
    void leave(int patient) { waiting_.erase(patient); }
    int next() {
        int best = waiting_.begin()->first;
        for (auto [patient, urgency] : waiting_) {
            if (urgency < waiting_[best]) best = patient;
        }
        waiting_.erase(best);
        return best;
    }
    bool has(int patient) const { return waiting_.contains(patient); }
    bool empty() const { return waiting_.empty(); }

private:
    std::map<int, int> waiting_;
};
}  // namespace

TEST_CASE("task5: a quiet night") {
    EmergencyRoom room(5);
    room.arrive(3, 7);
    room.arrive(1, 4);
    room.arrive(0, 4);
    room.arrive(4, 9);
    CHECK(room.next() == 0);
    room.change(4, 2);
    room.change(1, 8);
    CHECK(room.next() == 4);
    CHECK(room.next() == 3);
    room.arrive(2, 1);
    room.arrive(4, 8);
    room.leave(2);
    CHECK(room.next() == 1);
    CHECK(room.next() == 4);
}

TEST_CASE("task5: random nights") {
    tira::Random random(5);
    for (int round = 0; round < 400; round++) {
        int n = number(random, 1, 2 + round / 30);
        EmergencyRoom room(n);
        SimpleRoom simple;
        std::string calls = "EmergencyRoom(" + std::to_string(n) + ")";
        for (int i = 0; i < 5 + round / 8; i++) {
            int patient = number(random, 0, n - 1);
            int urgency = number(random, 1, 3 + round / 20);
            if (!simple.has(patient)) {
                calls += ", arrive(" + std::to_string(patient) + ", " + std::to_string(urgency) + ")";
                room.arrive(patient, urgency);
                simple.set(patient, urgency);
            } else if (random.number(1, 5) <= 3) {
                calls += ", change(" + std::to_string(patient) + ", " + std::to_string(urgency) + ")";
                room.change(patient, urgency);
                simple.set(patient, urgency);
            } else {
                calls += ", leave(" + std::to_string(patient) + ")";
                room.leave(patient);
                simple.leave(patient);
            }
            if (!simple.empty() && random.number(1, 3) == 1) {
                calls += ", next()";
                CAPTURE(calls);
                REQUIRE(room.next() == simple.next());
            }
        }
        while (!simple.empty()) {
            calls += ", next()";
            CAPTURE(calls);
            REQUIRE(room.next() == simple.next());
        }
    }
}

TEST_CASE("task5: a busy night") {
    tira::large_input("100,000 patients who all wait at the same time");
    const int n = 100'000;
    tira::Random random(55);
    EmergencyRoom room(n);
    std::vector<int> urgency = random.numbers(n, 1, 1'000'000);
    std::set<std::pair<int, int>> waiting;
    for (int patient = 0; patient < n; patient++) {
        room.arrive(patient, urgency[patient]);
        waiting.insert({urgency[patient], patient});
    }
    int mistakes = 0;
    while (!waiting.empty()) {
        int patient = number(random, 0, n - 1);
        if (waiting.erase({urgency[patient], patient}) > 0) {
            urgency[patient] = number(random, 1, 1'000'000);
            room.change(patient, urgency[patient]);
            waiting.insert({urgency[patient], patient});
        }
        mistakes += room.next() != waiting.begin()->second;
        waiting.erase(waiting.begin());
    }
    CHECK(mistakes == 0);
}

TEST_CASE("task6: a few results") {
    TopList list(3);
    CHECK(list.best() == std::vector<int>{});
    list.add(50);
    list.add(70);
    CHECK(list.best() == std::vector<int>{70, 50});
    list.add(60);
    list.add(40);
    CHECK(list.best() == std::vector<int>{70, 60, 50});
    list.add(70);
    list.add(-5);
    CHECK(list.best() == std::vector<int>{70, 70, 60});
}

TEST_CASE("task6: random results") {
    tira::Random random(6);
    for (int round = 0; round < 300; round++) {
        int k = number(random, 1, 1 + round / 30);
        std::vector<int> scores = random.numbers(number(random, 1, 3 + round / 15), 0, 9 + round / 5);
        TopList list(k);
        for (int score : scores) list.add(score);
        std::vector<int> want = scores;
        std::ranges::sort(want, std::ranges::greater());
        if (static_cast<int>(want.size()) > k) want.resize(k);
        CAPTURE(k);
        CAPTURE(scores);
        REQUIRE(list.best() == want);
    }
}

TEST_CASE("task6: many results") {
    // First only 20,000 results, and a list of the best 100. All results together would need 80,000 bytes.
    auto memory = tira::memory_of([] {
        TopList small(100);
        for (int i = 0; i < 20'000; i++) small.add(i * 7919 % 20'011);
    });
    REQUIRE(memory.peak <= 10'000);

    tira::large_input("500,000 results, and a list of the best 100,000");
    TopList list(100'000);
    for (int i = 0; i < 500'000; i++) list.add(i);
    std::vector<int> best = list.best();
    REQUIRE(best.size() == 100'000);
    CHECK(best.front() == 499'999);
    CHECK(best.back() == 400'000);
    CHECK(std::ranges::is_sorted(best, std::ranges::greater()));
}

namespace {
int longest_calm_slow(const std::vector<int>& temperatures, int d) {
    int longest = 0;
    for (std::size_t first = 0; first < temperatures.size(); first++) {
        int low = temperatures[first];
        int high = temperatures[first];
        for (std::size_t last = first; last < temperatures.size(); last++) {
            low = std::min(low, temperatures[last]);
            high = std::max(high, temperatures[last]);
            if (high - low <= d) longest = std::max(longest, static_cast<int>(last - first) + 1);
        }
    }
    return longest;
}
}  // namespace

TEST_CASE("task7: a few hours") {
    CHECK(longest_calm({5, 7, 6, 9, 8, 7, 12}, 3) == 5);
    CHECK(longest_calm({}, 3) == 0);
    CHECK(longest_calm({4}, 0) == 1);
    CHECK(longest_calm({4, 4, 5, 5, 5}, 0) == 3);
    CHECK(longest_calm({-10, 10, -10, 10}, 19) == 1);
    CHECK(longest_calm({-10, 10, -10, 10}, 20) == 4);
}

TEST_CASE("task7: random hours") {
    tira::Random random(7);
    for (int round = 0; round < 500; round++) {
        std::vector<int> temperatures = random.numbers(number(random, 1, 2 + round / 15), -5 - round / 50, 5 + round / 50);
        int d = number(random, 0, 8);
        CAPTURE(temperatures);
        CAPTURE(d);
        REQUIRE(longest_calm(temperatures, d) == longest_calm_slow(temperatures, d));
    }
}

TEST_CASE("task7: 1,000,000 hours") {
    tira::large_input("1,000,000 hours, and the temperature changes very slowly");
    std::vector<int> temperatures;
    for (int i = 0; i < 1'000'000; i++) temperatures.push_back(i / 1000);
    // 100 different temperatures, each of them for 1000 hours.
    CHECK(longest_calm(temperatures, 99) == 100'000);
    std::ranges::reverse(temperatures);
    CHECK(longest_calm(temperatures, 99) == 100'000);
    CHECK(longest_calm(std::vector<int>(1'000'000, 20), 0) == 1'000'000);
}

namespace {
class SimpleLimiter {
public:
    SimpleLimiter(int k, int seconds) : k_(k), seconds_(seconds) {}
    bool allow(const std::string& user, int time) {
        std::vector<int>& times = times_[user];
        bool allowed = std::ranges::count_if(times, [&](int t) { return t > time - seconds_; }) < k_;
        if (allowed) times.push_back(time);
        return allowed;
    }

private:
    int k_;
    int seconds_;
    std::map<std::string, std::vector<int>> times_;
};
}  // namespace

TEST_CASE("task8: a few requests") {
    Limiter limiter(2, 10);
    CHECK(limiter.allow("ada", 1));
    CHECK(limiter.allow("ada", 4));
    CHECK_FALSE(limiter.allow("ada", 8));
    CHECK(limiter.allow("ben", 8));
    CHECK(limiter.allow("ada", 11));
    CHECK_FALSE(limiter.allow("ada", 12));
    CHECK(limiter.allow("ben", 12));
    CHECK_FALSE(limiter.allow("ben", 17));
    CHECK(limiter.allow("ada", 14));
    CHECK(limiter.allow("ben", 18));
}

TEST_CASE("task8: random requests") {
    tira::Random random(8);
    for (int round = 0; round < 300; round++) {
        int k = number(random, 1, 1 + round / 60);
        int seconds = number(random, 1, 5 + round / 20);
        Limiter limiter(k, seconds);
        SimpleLimiter simple(k, seconds);
        std::string calls = "Limiter(" + std::to_string(k) + ", " + std::to_string(seconds) + ")";
        int time = 0;
        for (int i = 0; i < 5 + round / 5; i++) {
            time += number(random, 0, 3);
            std::string user = random.text(1, "abc");
            calls += ", allow(\"" + user + "\", " + std::to_string(time) + ")";
            CAPTURE(calls);
            REQUIRE(limiter.allow(user, time) == simple.allow(user, time));
        }
    }
}

TEST_CASE("task8: many requests") {
    // First 50,000 requests of one user at different times. All of their times would need 200,000 bytes.
    auto memory = tira::memory_of([] {
        Limiter small(10, 10);
        for (int i = 0; i < 50'000; i++) small.allow("ada", i);
    });
    REQUIRE(memory.peak <= 20'000);

    tira::large_input("1,000,000 requests of one user, who can have 200,000 requests at the same time");
    Limiter limiter(200'000, 100'000);
    int allowed = 0;
    for (int i = 0; i < 1'000'000; i++) allowed += limiter.allow("ada", i / 4);
    // In the first 50,000 seconds, there are 4 requests per second and we answer all of them. Then we wait
    // until the first ones are 100,000 seconds old.
    CHECK(allowed == 600'000);
    tira::large_input("500,000 requests of 50,000 users");
    Limiter many(3, 1000);
    allowed = 0;
    for (int i = 0; i < 500'000; i++) allowed += many.allow("user" + std::to_string(i % 50'000), i / 50'000);
    CHECK(allowed == 150'000);
}
