// The tests of week 4. To run the tests of one task: ./w04_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

#include <set>
#include <utility>

using namespace w04;

TEST_CASE("task1: short lists") {
    CHECK(count_common({1, 2, 2, 3}, {2, 5, 3, 2}) == 2);
    CHECK(count_common({1, 2, 3}, {4, 5}) == 0);
    CHECK(count_common({7, 7, 7}, {7, 7}) == 1);
    CHECK(count_common({-1, 0, 1}, {1, -1}) == 2);
    CHECK(count_common({}, {1}) == 0);
    CHECK(count_common({1}, {}) == 0);
}

TEST_CASE("task1: random lists") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        auto a = random.numbers(random.number(0, 2 + round / 20), 1, 3 + round / 20);
        auto b = random.numbers(random.number(0, 2 + round / 20), 1, 3 + round / 20);
        int want = 0;
        for (int x = 1; x <= 3 + round / 20; x++) want += std::ranges::contains(a, x) && std::ranges::contains(b, x);
        CAPTURE(a);
        CAPTURE(b);
        REQUIRE(count_common(a, b) == want);
    }
}

TEST_CASE("task1: long lists") {
    tira::large_input("two lists of 1,000,000 numbers");
    std::vector<int> a(1'000'000), b(1'000'000);
    for (int i = 0; i < 1'000'000; i++) {
        a[i] = 3 * i;
        b[i] = 2 * i;
    }
    // The numbers in both lists are the multiples of 6 that are smaller than 2,000,000.
    CHECK(count_common(a, b) == 333'334);
}

TEST_CASE("task2: short lists") {
    CHECK(first_single({"to", "be", "or", "not", "to", "be"}) == "or");
    CHECK(first_single({"a", "b", "a"}) == "b");
    CHECK(first_single({"a", "a"}) == "");
    CHECK(first_single({"zebra", "ant"}) == "zebra");
    CHECK(first_single({}) == "");
}

TEST_CASE("task2: random lists") {
    tira::Random random(2);
    for (int round = 0; round < 300; round++) {
        std::vector<std::string> words(random.number(1, 2 + round / 20));
        for (std::string& word : words) word = random.text(random.number(1, 2), round % 2 == 0 ? "ab" : "abcd");
        std::string want;
        for (const std::string& word : words) {
            if (std::ranges::count(words, word) == 1) {
                want = word;
                break;
            }
        }
        CAPTURE(words);
        REQUIRE(first_single(words) == want);
    }
}

TEST_CASE("task2: a long list") {
    tira::large_input("500,001 words");
    std::vector<std::string> words;
    for (int i = 0; i < 500'000; i++) words.push_back("word" + std::to_string(i % 250'000));
    words.push_back("rare");
    CHECK(first_single(words) == "rare");
}

TEST_CASE("task3: short lists") {
    CHECK(largest_group({"listen", "tea", "silent", "ate", "enlist"}) == 3);
    CHECK(largest_group({"a", "b", "c"}) == 1);
    CHECK(largest_group({"ab", "ba", "ab"}) == 3);
    CHECK(largest_group({"aab", "abb"}) == 1);
    CHECK(largest_group({"ad", "bc"}) == 1);
    CHECK(largest_group({}) == 0);
}

TEST_CASE("task3: random lists") {
    tira::Random random(3);
    for (int round = 0; round < 300; round++) {
        std::vector<std::string> words(random.number(1, 2 + round / 20));
        for (std::string& word : words) word = random.text(random.number(1, 4), round % 2 == 0 ? "ab" : "abc");
        int want = 0;
        for (const std::string& a : words) {
            int group = 0;
            for (const std::string& b : words) group += std::is_permutation(a.begin(), a.end(), b.begin(), b.end());
            want = std::max(want, group);
        }
        CAPTURE(words);
        REQUIRE(largest_group(words) == want);
    }
}

TEST_CASE("task3: a long list") {
    tira::large_input("300,000 words");
    tira::Random random(33);
    std::vector<std::string> words(300'000);
    for (std::string& word : words) word = random.text(10, "abcdefghijklmnopqrstuvwxyz");
    for (int i = 0; i < 300'000; i += 3) {
        std::vector<char> letters = {'a', 'l', 'g', 'o', 'r', 'i', 't', 'h', 'm', 's', 's'};
        random.shuffle(letters);
        words[i] = std::string(letters.begin(), letters.end());
    }
    CHECK(largest_group(words) == 100'000);
}

TEST_CASE("task4: short lists") {
    CHECK(count_pairs({1, 2, 3, 4, 5}, 3) == 4);
    CHECK(count_pairs({3, 3, 3}, 3) == 3);
    CHECK(count_pairs({2, 2, 2, 2}, 4) == 6);
    CHECK(count_pairs({-1, 1, -4, 5}, 5) == 2);
    CHECK(count_pairs({-1, -2}, 3) == 1);
    CHECK(count_pairs({1, 2, 3}, 1) == 3);
    CHECK(count_pairs({7}, 7) == 0);
    CHECK(count_pairs({}, 2) == 0);
}

TEST_CASE("task4: random lists") {
    tira::Random random(4);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 20), k = random.number(1, 8);
        auto numbers = random.numbers(n, -10, 10);
        long long want = 0;
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) want += (numbers[i] + numbers[j]) % k == 0;
        }
        CAPTURE(numbers);
        CAPTURE(k);
        REQUIRE(count_pairs(numbers, k) == want);
    }
}

TEST_CASE("task4: long lists") {
    tira::large_input("1,000,000 numbers, k = 3 and k = 1,000,000");
    CHECK(count_pairs(std::vector<int>(1'000'000, 3), 3) == 1'000'000LL * 999'999 / 2);
    std::vector<int> numbers(1'000'000);
    for (int i = 0; i < 1'000'000; i++) numbers[i] = i - 1'000'000;
    // Each remainder from 1 to 999,999 has one partner, and 500,000 is its own partner.
    CHECK(count_pairs(numbers, 1'000'000) == 499'999);
}

TEST_CASE("task5: short playlists") {
    CHECK(shortest_tour({1, 2, 1, 1, 3, 2, 2}) == 3);
    CHECK(shortest_tour({1, 1, 1}) == 1);
    CHECK(shortest_tour({1, 2, 3, 4}) == 4);
    CHECK(shortest_tour({3, 1, 1, 1, 2, 1, 3}) == 3);
    CHECK(shortest_tour({5}) == 1);
    CHECK(shortest_tour({}) == 0);
}

TEST_CASE("task5: random playlists") {
    tira::Random random(5);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 15);
        auto songs = random.numbers(n, 1, random.number(1, 5));
        std::size_t different = std::set<int>(songs.begin(), songs.end()).size();
        int want = n;
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j <= n; j++) {
                if (std::set<int>(songs.begin() + i, songs.begin() + j).size() == different) want = std::min(want, j - i);
            }
        }
        CAPTURE(songs);
        REQUIRE(shortest_tour(songs) == want);
    }
}

TEST_CASE("task5: a long playlist") {
    tira::large_input("a playlist of 1,000,000 songs");
    std::vector<int> songs(1'000'000);
    for (int i = 0; i < 1'000'000; i++) songs[i] = i < 600'000 ? i % 300'000 : i % 1000;
    // The songs 0, 1, 2, ..., 299,999, twice, and then only the first thousand of them.
    CHECK(shortest_tour(songs) == 300'000);
    songs[999'999] = 1'000'000'000;
    // Now the last song belongs to the part, and also song 1,000 at the index 301,000.
    CHECK(shortest_tour(songs) == 1'000'000 - 301'000);
}

TEST_CASE("task6: short diaries") {
    CHECK(longest_balanced("++-+--++") == 6);
    CHECK(longest_balanced("+-") == 2);
    CHECK(longest_balanced("-+-+") == 4);
    CHECK(longest_balanced("+++") == 0);
    CHECK(longest_balanced("---++") == 4);
    CHECK(longest_balanced("+") == 0);
    CHECK(longest_balanced("") == 0);
}

TEST_CASE("task6: random diaries") {
    tira::Random random(6);
    for (int round = 0; round < 300; round++) {
        std::string days = random.text(random.number(0, 2 + round / 12), round % 2 == 0 ? "+-" : "++-");
        int n = days.size(), want = 0;
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j <= n; j++) {
                if (2 * std::count(days.begin() + i, days.begin() + j, '+') == j - i) want = std::max(want, j - i);
            }
        }
        CAPTURE(days);
        REQUIRE(longest_balanced(days) == want);
    }
}

TEST_CASE("task6: long diaries") {
    tira::large_input("diaries of 1,000,000 days");
    CHECK(longest_balanced(std::string(600'000, '+') + std::string(400'000, '-')) == 800'000);
    CHECK(longest_balanced(std::string(1'000'000, '-')) == 0);
}

// The place of x, or the free place where it belongs, and how many places we look at.
static std::pair<int, int> slow_find(const std::vector<int>& table, int x) {
    int n = table.size();
    for (int step = 0; step < n; step++) {
        int i = (x % n + step) % n;
        if (table[i] == x || table[i] == -1) return {i, step + 1};
    }
    return {-1, n};
}

TEST_CASE("task7: a table with 5 places") {
    std::vector<int> table(5, -1);
    CHECK(insert(table, 7) == 1);
    CHECK(insert(table, 12) == 2);
    CHECK(insert(table, 2) == 3);
    CHECK(insert(table, 4) == 2);
    CHECK(table == std::vector{4, -1, 7, 12, 2});
    CHECK(contains(table, 7));
    CHECK(contains(table, 12));
    CHECK(contains(table, 2));
    CHECK(contains(table, 4));
    CHECK_FALSE(contains(table, 0));
    CHECK_FALSE(contains(table, 1));
    CHECK_FALSE(contains(table, 17));
    CHECK(insert(table, 12) == 2);  // it's already there
    CHECK(table == std::vector{4, -1, 7, 12, 2});
}

TEST_CASE("task7: random tables") {
    tira::Random random(7);
    for (int round = 0; round < 300; round++) {
        int n = random.number(2, 3 + round / 20);
        std::vector<int> table(n, -1), want(n, -1), inserted;
        for (int count = random.number(1, n - 1); count > 0; count--) {
            int x = random.number(0, 3 * n);
            auto [place, looked_at] = slow_find(want, x);
            want[place] = x;
            inserted.push_back(x);
            CAPTURE(n);
            CAPTURE(inserted);
            REQUIRE(insert(table, x) == looked_at);
            REQUIRE(table == want);
        }
        for (int x = 0; x <= 4 * n; x++) {
            CAPTURE(table);
            CAPTURE(x);
            REQUIRE(contains(table, x) == std::ranges::contains(want, x));
        }
    }
}

TEST_CASE("task7: a large table") {
    tira::large_input("a table with 1,000,003 places and 500,000 elements");
    std::vector<int> table(1'000'003, -1);
    long long looked_at = 0;
    for (int i = 0; i < 500'000; i++) looked_at += insert(table, 4000 * i % 1'999'993);
    int found = 0;
    for (int x = 0; x < 1'000'000; x++) found += contains(table, x);
    CHECK(found == std::ranges::count_if(table, [](int x) { return x != -1 && x < 1'000'000; }));
    CHECK(looked_at < 1'000'000);
}

TEST_CASE("task8: short paths") {
    CHECK(first_return("NNESWW") == 5);
    CHECK(first_return("NS") == 2);
    CHECK(first_return("NESW") == 4);
    CHECK(first_return("NNEE") == -1);
    CHECK(first_return("EENWWSS") == 6);
    CHECK(first_return("EEEW") == 4);
    CHECK(first_return("") == -1);
}

TEST_CASE("task8: random paths") {
    tira::Random random(8);
    for (int round = 0; round < 300; round++) {
        std::string path = random.text(random.number(1, 3 + round / 15), round % 3 == 0 ? "NSEW" : "NNNSEEEW");
        std::set<std::pair<int, int>> visited = {{0, 0}};
        int x = 0, y = 0, want = -1, n = path.size();
        for (int i = 0; i < n && want == -1; i++) {
            x += (path[i] == 'E') - (path[i] == 'W');
            y += (path[i] == 'N') - (path[i] == 'S');
            if (!visited.insert({x, y}).second) want = i + 1;
        }
        CAPTURE(path);
        REQUIRE(first_return(path) == want);
    }
}

TEST_CASE("task8: a large square") {
    tira::large_input("a path of 1,000,000 steps around a square");
    std::string path;
    for (char c : {'N', 'E', 'S', 'W'}) path += std::string(250'000, c);
    CHECK(first_return(path) == 1'000'000);
}

TEST_CASE("task8: zigzag paths") {
    // On the way ESESES..., the sum x + y is always 0 or 1. If you calculate the hash value
    // of a point from its coordinates, points like these shouldn't all get the same one.
    tira::large_input("two zigzag paths of 1,000,000 steps");
    std::string down, up;
    for (int i = 0; i < 500'000; i++) {
        down += "ES";
        up += "EN";
    }
    CHECK(first_return(down) == -1);
    CHECK(first_return(up) == -1);
}
