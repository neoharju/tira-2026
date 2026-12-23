// The tests of week 9. To run the tests of one task: ./w09_test -tc="task3*"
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

using namespace w09;

namespace {

using Pairs = std::vector<std::pair<int, int>>;

// Each pair of the numbers 0, 1, ..., n - 1 is in the list with a chance of `percent`.
Pairs random_pairs(tira::Random& random, int n, int percent) {
    Pairs pairs;
    for (int a = 0; a < n; a++) {
        for (int b = a + 1; b < n; b++) {
            if (random.number(1, 100) <= percent) pairs.push_back(random.number(0, 1) ? std::pair{a, b} : std::pair{b, a});
        }
    }
    random.shuffle(pairs);
    return pairs;
}

}  // namespace

namespace {
// Each number `code` stands for one formula. Its digits in base 3 tell us what we write
// between the digits.
int count_formulas_slow(const std::string& digits, long long target) {
    int count = 0;
    int all = 1;
    for (std::size_t i = 1; i < digits.size(); i++) all *= 3;
    for (int code = 0; code < all; code++) {
        std::vector<long long> numbers = {digits[0] - '0'};
        std::vector<int> signs = {1};
        int rest = code;
        for (std::size_t i = 1; i < digits.size(); i++, rest /= 3) {
            int digit = digits[i] - '0';
            if (rest % 3 == 0) {
                numbers.back() = 10 * numbers.back() + digit;
            } else {
                numbers.push_back(digit);
                signs.push_back(rest % 3 == 1 ? 1 : -1);
            }
        }
        long long sum = 0;
        for (std::size_t i = 0; i < numbers.size(); i++) sum += signs[i] * numbers[i];
        count += sum == target;
    }
    return count;
}
}  // namespace

TEST_CASE("task1: small formulas") {
    CHECK(count_formulas("1234", 10) == 1);
    CHECK(count_formulas("1234", 13) == 1);
    CHECK(count_formulas("1234", 20) == 1);
    CHECK(count_formulas("1234", 7) == 0);
    CHECK(count_formulas("123456789", 100) == 11);
    CHECK(count_formulas("7", 7) == 1);
    CHECK(count_formulas("7", -7) == 0);
    CHECK(count_formulas("105", 6) == 3);  // 1+0+5, 1-0+5 and 1+05
    CHECK(count_formulas("000", 0) == 9);
    CHECK(count_formulas("12", -1) == 1);
}

TEST_CASE("task1: random formulas") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        std::string digits = random.text(1 + round / 50, round % 3 == 0 ? "012" : "0123456789");
        long long target = random.number(-10, 20 + round / 5);
        CAPTURE(digits);
        CAPTURE(target);
        REQUIRE(count_formulas(digits, target) == count_formulas_slow(digits, target));
    }
}

TEST_CASE("task1: twelve digits") {
    CHECK(count_formulas("999999999999", 999'999'999'999) == 1);
    CHECK(count_formulas("999999999999", 9 - 99'999'999'999) == 1);
    CHECK(count_formulas("123456789012", 100) == count_formulas_slow("123456789012", 100));
    CHECK(count_formulas("000000000000", 0) == 177'147);
}

namespace {
// Is there a team with `size` people, who all come after the person `first`?
bool team_possible(int k, const std::vector<std::vector<int>>& people, std::size_t first, int size, std::multiset<int>& skills) {
    if (std::set<int>(skills.begin(), skills.end()).size() == static_cast<std::size_t>(k)) return true;
    if (size == 0) return false;
    for (std::size_t i = first; i < people.size(); i++) {
        for (int skill : people[i]) skills.insert(skill);
        bool possible = team_possible(k, people, i + 1, size - 1, skills);
        for (int skill : people[i]) skills.erase(skills.find(skill));
        if (possible) return true;
    }
    return false;
}

int smallest_team_slow(int k, const std::vector<std::vector<int>>& people) {
    for (int size = 1; size <= static_cast<int>(people.size()); size++) {
        std::multiset<int> skills;
        if (team_possible(k, people, 0, size, skills)) return size;
    }
    return -1;
}

// People with random skills, each with a chance of `percent`.
std::vector<std::vector<int>> random_people(tira::Random& random, int n, int k, int percent) {
    std::vector<std::vector<int>> people(n);
    for (std::vector<int>& skills : people) {
        for (int skill : random.permutation(k)) {
            if (random.number(1, 100) <= percent) skills.push_back(skill);
        }
    }
    return people;
}
}  // namespace

TEST_CASE("task2: small teams") {
    CHECK(smallest_team(3, {{0}, {1}, {0, 2}, {1, 2}}) == 2);
    CHECK(smallest_team(3, {{0, 1, 2}}) == 1);
    CHECK(smallest_team(3, {{0, 1}, {1}, {}}) == -1);
    CHECK(smallest_team(1, {{}, {0}}) == 1);
    CHECK(smallest_team(4, {{0}, {1}, {2}, {3}}) == 4);
    // The person with the most skills isn't in the best team.
    CHECK(smallest_team(6, {{1, 2, 3, 4}, {0, 1, 2}, {3, 4, 5}}) == 2);
}

TEST_CASE("task2: random teams") {
    tira::Random random(2);
    for (int round = 0; round < 300; round++) {
        int k = static_cast<int>(random.number(1, 2 + round / 40));
        auto people = random_people(random, static_cast<int>(random.number(1, 2 + round / 40)), k, 20 + round % 5 * 10);
        CAPTURE(k);
        CAPTURE(people);
        REQUIRE(smallest_team(k, people) == smallest_team_slow(k, people));
    }
}

TEST_CASE("task2: 20 people and 30 skills") {
    tira::large_input("20 people and 30 skills");
    // Three people who have all of the skills together, and 17 others who have many skills,
    // but not the last one.
    std::vector<std::vector<int>> people(20);
    for (int skill = 0; skill < 30; skill++) {
        people[5 + skill % 3 * 6].push_back(skill);
        for (int person = 0; person < 20; person++) {
            if (person % 6 != 5 && skill < 29 && (person + skill) % 4 != 0) people[person].push_back(skill);
        }
    }
    CHECK(smallest_team(30, people) == 3);
    // Each of 20 people is the only one with some skill.
    for (int person = 0; person < 20; person++) people[person] = {person, 20 + person % 10};
    CHECK(smallest_team(30, people) == 20);
}

namespace {
// The best result for the people in the group `mask`, if `last` stands at the end of the row.
int best_photo_slow(int n, const Pairs& wishes) {
    std::vector<std::vector<int>> wish(n, std::vector<int>(n));
    for (auto [a, b] : wishes) wish[a][b] = wish[b][a] = 1;
    std::vector<std::vector<int>> best(1 << n, std::vector<int>(n, -1));
    int result = 0;
    for (int mask = 1; mask < (1 << n); mask++) {
        for (int last = 0; last < n; last++) {
            if (!((mask >> last) & 1)) continue;
            int rest = mask ^ (1 << last);
            best[mask][last] = 0;
            for (int before = 0; before < n; before++) {
                if ((rest >> before) & 1) best[mask][last] = std::max(best[mask][last], best[rest][before] + wish[before][last]);
            }
            result = std::max(result, best[mask][last]);
        }
    }
    return result;
}
}  // namespace

TEST_CASE("task3: small photos") {
    CHECK(best_photo(4, {{0, 1}, {0, 2}, {0, 3}, {1, 2}}) == 3);
    CHECK(best_photo(1, {}) == 0);
    CHECK(best_photo(2, {{1, 0}}) == 1);
    CHECK(best_photo(3, {{0, 1}, {1, 2}, {2, 0}}) == 2);
    CHECK(best_photo(5, {{0, 1}, {0, 2}, {0, 3}, {0, 4}}) == 2);
    CHECK(best_photo(6, {{0, 1}, {1, 2}, {2, 0}, {3, 4}, {4, 5}, {5, 3}}) == 4);
}

TEST_CASE("task3: random photos") {
    tira::Random random(3);
    for (int round = 0; round < 200; round++) {
        int n = static_cast<int>(random.number(1, 2 + round / 40));
        Pairs wishes = random_pairs(random, n, 20 + round % 4 * 20);
        CAPTURE(n);
        CAPTURE(wishes);
        REQUIRE(best_photo(n, wishes) == best_photo_slow(n, wishes));
    }
}

TEST_CASE("task3: nine people") {
    tira::large_input("9 people with 36 wishes");
    tira::Random random(33);
    CHECK(best_photo(9, random_pairs(random, 9, 100)) == 8);
    Pairs wishes = random_pairs(random, 9, 25);
    CHECK(best_photo(9, wishes) == best_photo_slow(9, wishes));
}

namespace {
bool is_boring(const std::string& word) {
    for (std::size_t start = 0; start < word.size(); start++) {
        for (std::size_t length = 1; start + 2 * length <= word.size(); length++) {
            if (word.substr(start, length) == word.substr(start + length, length)) return true;
        }
    }
    return false;
}

int count_words_slow(int n) {
    std::vector<std::string> words = {""};
    for (int i = 0; i < n; i++) {
        std::vector<std::string> longer;
        for (const std::string& word : words) {
            for (char letter : {'a', 'b', 'c'}) longer.push_back(word + letter);
        }
        words = longer;
    }
    return static_cast<int>(std::ranges::count_if(words, [](const std::string& word) { return !is_boring(word); }));
}
}  // namespace

TEST_CASE("task4: short words") {
    CHECK(count_words(1) == 3);
    CHECK(count_words(2) == 6);
    CHECK(count_words(3) == 12);
    CHECK(count_words(4) == 18);
    for (int n = 5; n <= 8; n++) {
        CAPTURE(n);
        CHECK(count_words(n) == count_words_slow(n));
    }
}

TEST_CASE("task4: long words") {
    CHECK(count_words(20) == 2388);
    tira::large_input("words with 35 letters");
    CHECK(count_words(35) == 129'516);
}

namespace {
// The fewest days for each group of exams. The last day has some of these exams, and there
// may be no conflict between them.
int fewest_days_slow(int n, const Pairs& conflicts) {
    std::vector<int> conflict(n);
    for (auto [a, b] : conflicts) {
        conflict[a] |= 1 << b;
        conflict[b] |= 1 << a;
    }
    std::vector<char> free(1 << n, true);
    std::vector<int> fewest(1 << n);
    for (int mask = 1; mask < (1 << n); mask++) {
        int first = 0;
        while (!((mask >> first) & 1)) first++;
        int rest = mask ^ (1 << first);
        free[mask] = free[rest] && (conflict[first] & rest) == 0;
        fewest[mask] = n;
        // The exam `first` is on the last day, together with the exams in `more`.
        for (int more = rest;; more = (more - 1) & rest) {
            if (free[more | (1 << first)]) fewest[mask] = std::min(fewest[mask], fewest[rest ^ more] + 1);
            if (more == 0) break;
        }
    }
    return fewest[(1 << n) - 1];
}
}  // namespace

TEST_CASE("task5: small timetables") {
    CHECK(fewest_days(5, {{0, 1}, {1, 2}, {2, 3}, {3, 4}, {4, 0}}) == 3);
    CHECK(fewest_days(1, {}) == 1);
    CHECK(fewest_days(4, {}) == 1);
    CHECK(fewest_days(2, {{1, 0}}) == 2);
    CHECK(fewest_days(4, {{0, 1}, {1, 2}, {2, 3}, {3, 0}}) == 2);
    CHECK(fewest_days(4, {{0, 1}, {0, 2}, {0, 3}, {1, 2}, {1, 3}, {2, 3}}) == 4);
    // The exams 0 and 1 have to be on different days here, although there's no conflict between them.
    CHECK(fewest_days(4, {{0, 2}, {2, 3}, {3, 1}}) == 2);
}

TEST_CASE("task5: random timetables") {
    tira::Random random(5);
    for (int round = 0; round < 300; round++) {
        int n = static_cast<int>(random.number(1, 2 + round / 40));
        Pairs conflicts = random_pairs(random, n, 20 + round % 5 * 15);
        CAPTURE(n);
        CAPTURE(conflicts);
        REQUIRE(fewest_days(n, conflicts) == fewest_days_slow(n, conflicts));
    }
}

TEST_CASE("task5: 14 exams") {
    tira::large_input("14 exams");
    tira::Random random(55);
    CHECK(fewest_days(14, {}) == 1);
    CHECK(fewest_days(14, random_pairs(random, 14, 100)) == 14);
    for (int percent : {30, 50, 70, 80}) {
        Pairs conflicts = random_pairs(random, 14, percent);
        CAPTURE(conflicts);
        CHECK(fewest_days(14, conflicts) == fewest_days_slow(14, conflicts));
    }
    // Only exams with neighbouring numbers can be on the same day.
    Pairs conflicts;
    for (int a = 0; a < 14; a++) {
        for (int b = a + 2; b < 14; b++) conflicts.push_back({a, b});
    }
    CHECK(fewest_days(14, conflicts) == 7);
}

namespace {
std::string show(const std::vector<Guest>& guests) {
    std::string text;
    for (auto [arrives, leaves] : guests) text += "(" + std::to_string(arrives) + ", " + std::to_string(leaves) + ") ";
    return text;
}

// All groups of moments when somebody leaves.
int fewest_photos_slow(const std::vector<Guest>& guests) {
    int n = static_cast<int>(guests.size());
    int best = n;
    for (int mask = 0; mask < (1 << n); mask++) {
        int photos = 0;
        std::vector<bool> seen(n);
        for (int i = 0; i < n; i++) {
            if (!((mask >> i) & 1)) continue;
            photos++;
            for (int j = 0; j < n; j++) {
                if (guests[j].arrives <= guests[i].leaves && guests[i].leaves <= guests[j].leaves) seen[j] = true;
            }
        }
        if (std::ranges::count(seen, false) == 0) best = std::min(best, photos);
    }
    return best;
}
}  // namespace

TEST_CASE("task6: small parties") {
    CHECK(fewest_photos({{1, 4}, {3, 6}, {5, 8}, {7, 9}}) == 2);
    CHECK(fewest_photos({}) == 0);
    CHECK(fewest_photos({{5, 5}}) == 1);
    CHECK(fewest_photos({{1, 3}, {3, 5}}) == 1);
    CHECK(fewest_photos({{1, 3}, {4, 5}}) == 2);
    CHECK(fewest_photos({{0, 100}, {1, 2}, {3, 4}, {5, 6}}) == 3);
    CHECK(fewest_photos({{0, 1}, {0, 1'000'000'000}, {1'000'000'000, 1'000'000'000}}) == 2);
}

TEST_CASE("task6: random parties") {
    tira::Random random(6);
    for (int round = 0; round < 400; round++) {
        std::vector<Guest> guests(random.number(1, 2 + round / 50));
        for (Guest& guest : guests) {
            guest.arrives = static_cast<int>(random.number(0, 5 + round / 20));
            guest.leaves = guest.arrives + static_cast<int>(random.number(0, 4 + round % 5));
        }
        CAPTURE(show(guests));
        REQUIRE(fewest_photos(guests) == fewest_photos_slow(guests));
    }
}

TEST_CASE("task6: a large party") {
    tira::large_input("200,000 guests who come in pairs");
    std::vector<Guest> guests;
    for (int i = 0; i < 100'000; i++) {
        guests.push_back({10 * i, 10 * i + 5});
        guests.push_back({10 * i + 4, 10 * i + 8});
    }
    tira::Random random(66);
    random.shuffle(guests);
    CHECK(fewest_photos(guests) == 100'000);
}

namespace {
long long cost_of(const std::vector<int>& order, const std::vector<int>& minutes, const std::vector<int>& cost) {
    long long time = 0;
    long long sum = 0;
    for (int i : order) {
        time += minutes[i];
        sum += time * cost[i];
    }
    return sum;
}

long long least_cost_slow(const std::vector<int>& minutes, const std::vector<int>& cost) {
    std::vector<int> order(minutes.size());
    for (std::size_t i = 0; i < order.size(); i++) order[i] = static_cast<int>(i);
    long long best = cost_of(order, minutes, cost);
    while (std::ranges::next_permutation(order).found) best = std::min(best, cost_of(order, minutes, cost));
    return best;
}
}  // namespace

TEST_CASE("task7: a few documents") {
    CHECK(least_cost({3, 1, 2}, {2, 1, 4}) == 23);
    CHECK(least_cost({}, {}) == 0);
    CHECK(least_cost({5}, {7}) == 35);
    CHECK(least_cost({1, 10}, {1, 100}) == 1011);
    CHECK(least_cost({2, 2, 2}, {1, 2, 3}) == 20);
}

TEST_CASE("task7: random documents") {
    tira::Random random(7);
    for (int round = 0; round < 300; round++) {
        int n = static_cast<int>(random.number(1, 2 + round / 60));
        std::vector<int> minutes = random.numbers(n, 1, 5 + round / 10);
        std::vector<int> cost = random.numbers(n, 1, 5 + round / 10);
        CAPTURE(minutes);
        CAPTURE(cost);
        REQUIRE(least_cost(minutes, cost) == least_cost_slow(minutes, cost));
    }
}

TEST_CASE("task7: many documents") {
    tira::large_input("200,000 documents");
    // Two kinds of documents: 1 minute and 1000 euros, and 1000 minutes and 1 euro.
    std::vector<int> minutes;
    std::vector<int> cost;
    for (int i = 0; i < 200'000; i++) {
        minutes.push_back(i % 2 == 0 ? 1000 : 1);
        cost.push_back(i % 2 == 0 ? 1 : 1000);
    }
    long long m = 100'000;
    // The short ones are ready after 1, 2, ..., m minutes, and the long ones after m + 1000, m + 2000, ...
    CHECK(least_cost(minutes, cost) == 1000 * (m * (m + 1) / 2) + m * m + 1000 * (m * (m + 1) / 2));
}

namespace {
int greedy(const std::vector<int>& coins, int x) {
    int count = 0;
    for (int coin = x; coin > 0; coin--) {
        if (!std::ranges::contains(coins, coin)) continue;
        while (x >= coin) {
            x -= coin;
            count++;
        }
    }
    return count;
}

int first_mistake_slow(const std::vector<int>& coins) {
    int limit = 2 * coins.back() + 1;
    std::vector<int> fewest = {0};
    for (int x = 1; x <= limit; x++) {
        int best = x;
        for (int coin : coins) {
            if (coin <= x) best = std::min(best, fewest[x - coin] + 1);
        }
        fewest.push_back(best);
        if (greedy(coins, x) > best) return x;
    }
    return 0;
}
}  // namespace

TEST_CASE("task8: a few coins") {
    CHECK(first_mistake({1, 4, 5}) == 8);
    CHECK(first_mistake({1, 2, 5}) == 0);
    CHECK(first_mistake({1, 3, 4}) == 6);
    CHECK(first_mistake({1, 10, 25}) == 30);
    CHECK(first_mistake({1, 5, 10, 25}) == 0);
    CHECK(first_mistake({1, 7, 10}) == 14);
    CHECK(first_mistake({1, 3, 6, 12, 24, 30}) == 48);
    CHECK(first_mistake({1, 2, 5, 10, 20, 50, 100, 200}) == 0);
    CHECK(first_mistake({1, 9}) == 0);
    CHECK(first_mistake({1}) == 0);
}

TEST_CASE("task8: random coins") {
    tira::Random random(8);
    for (int round = 0; round < 300; round++) {
        std::set<int> values = {1};
        int count = static_cast<int>(random.number(1, 2 + round / 60));
        for (int i = 0; i < count; i++) values.insert(static_cast<int>(random.number(2, 6 + round / 10)));
        std::vector<int> coins(values.begin(), values.end());
        CAPTURE(coins);
        REQUIRE(first_mistake(coins) == first_mistake_slow(coins));
    }
}

TEST_CASE("task8: large coins") {
    tira::large_input("20 coins, and the largest one is worth 100,000");
    // Each coin fits into the next one, so the greedy algorithm is always right.
    CHECK(first_mistake({1, 5, 10, 50, 100, 500, 1000, 5000, 10'000, 50'000, 100'000}) == 0);
    std::vector<int> coins = {1};
    for (int i = 18; i >= 0; i--) coins.push_back(100'000 - i);
    // The two smallest large coins: 99,982 + 99,982 = 199,964, and the greedy algorithm takes
    // the coin 100,000 and then 99,964 times the coin 1. For smaller sums from 100,001 on,
    // there's only one way.
    CHECK(first_mistake(coins) == 199'964);
}
