// The tests of week 2. To run the tests of one task: ./w02_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests begin with small inputs and use REQUIRE, so they show you a small example
// of an input that your code gets wrong.
#include "tasks.hpp"
#include "testing.hpp"

using namespace w02;

TEST_CASE("task1: small texts") {
    CHECK(typed("ab<c") == "ac");
    CHECK(typed("<<a") == "a");
    CHECK(typed("abc") == "abc");
    CHECK(typed("abc<<<") == "");
    CHECK(typed("") == "");
    CHECK(typed("ab<<<cd<e") == "ce");
}

TEST_CASE("task1: random keys") {
    tira::Random random(1);
    for (int round = 0; round < 300; round++) {
        std::string keys = random.text(random.number(0, 1 + round / 10), round % 2 == 0 ? "ab<" : "abcd<");
        // The simple way: look for a letter with a '<' behind it, and remove both. At the end,
        // only the '<' at the beginning are left.
        std::string want = keys;
        while (true) {
            std::size_t i = 1;
            while (i < want.size() && !(want[i] == '<' && want[i - 1] != '<')) i++;
            if (i >= want.size()) break;
            want.erase(i - 1, 2);
        }
        std::erase(want, '<');
        CAPTURE(keys);
        REQUIRE(typed(keys) == want);
    }
}

TEST_CASE("task1: a million keys") {
    tira::large_input("1,000,000 keys");
    // Half a million letters, and then a letter and a backspace again and again.
    std::string keys(500'000, 'a');
    for (int i = 0; i < 250'000; i++) keys += "b<";
    CHECK((typed(keys) == std::string(500'000, 'a')));
}

static std::vector<int> thinned(std::vector<int> values, int d) {
    thin_out(values, d);
    return values;
}

TEST_CASE("task2: short lists") {
    CHECK(thinned({20, 21, 23, 22, 25, 26, 21}, 3) == std::vector{20, 23, 26, 21});
    CHECK(thinned({1, 2, 3, 4, 5}, 1) == std::vector{1, 2, 3, 4, 5});
    CHECK(thinned({1, 2, 3, 4, 5}, 2) == std::vector{1, 3, 5});
    CHECK(thinned({5, 5, 5}, 1) == std::vector{5});
    CHECK(thinned({5, 5, 5}, 0) == std::vector{5, 5, 5});
    CHECK(thinned({7}, 100) == std::vector{7});
    CHECK(thinned({}, 3) == std::vector<int>{});
}

TEST_CASE("task2: random lists") {
    tira::Random random(2);
    for (int round = 0; round < 300; round++) {
        auto values = random.numbers(random.number(0, 1 + round / 10), -10, 10);
        int d = random.number(0, 6);
        std::vector<int> want;
        for (int x : values) {
            if (want.empty() || std::abs(x - want.back()) >= d) want.push_back(x);
        }
        CAPTURE(values);
        CAPTURE(d);
        REQUIRE(thinned(values, d) == want);
    }
}

TEST_CASE("task2: a long list, and the memory") {
    tira::large_input("a list of 1,000,000 numbers");
    std::vector<int> values(1'000'000);
    for (int i = 0; i < 1'000'000; i++) values[i] = i;
    auto memory = tira::memory_of([&] { thin_out(values, 2); });
    REQUIRE(values.size() == 500'000);
    CHECK(values[499'999] == 999'998);
    MESSAGE("your function took ", memory.peak, " bytes with new");
    CHECK(memory.peak < 1000);
}

TEST_CASE("task3: short lists") {
    CHECK(insert_all({10, 20, 30}, {0, 2, 2, 3}, {1, 2, 3, 4}) == std::vector{1, 10, 20, 2, 3, 30, 4});
    CHECK(insert_all({10, 20, 30}, {}, {}) == std::vector{10, 20, 30});
    CHECK(insert_all({}, {0, 0, 0}, {1, 2, 3}) == std::vector{1, 2, 3});
    CHECK(insert_all({5}, {1}, {6}) == std::vector{5, 6});
    CHECK(insert_all({5}, {0}, {6}) == std::vector{6, 5});
}

TEST_CASE("task3: random lists") {
    tira::Random random(3);
    for (int round = 0; round < 300; round++) {
        int n = random.number(0, 1 + round / 20), m = random.number(0, 1 + round / 20);
        auto numbers = random.numbers(n, 10, 99), values = random.numbers(m, 100, 999), positions = random.numbers(m, 0, n);
        std::ranges::sort(positions);
        std::vector<int> want = numbers;
        for (int j = m - 1; j >= 0; j--) want.insert(want.begin() + positions[j], values[j]);
        CAPTURE(numbers);
        CAPTURE(positions);
        CAPTURE(values);
        REQUIRE(insert_all(numbers, positions, values) == want);
    }
}

TEST_CASE("task3: long lists") {
    tira::large_input("1,000,000 numbers and 1,000,000 new values");
    std::vector<int> numbers(1'000'000), positions(1'000'000), values(1'000'000);
    for (int i = 0; i < 1'000'000; i++) numbers[i] = 2 * i, positions[i] = i + 1, values[i] = 2 * i + 1;
    auto result = insert_all(numbers, positions, values);
    REQUIRE(result.size() == 2'000'000);
    bool right = true;
    for (int i = 0; i < 2'000'000; i++) right = right && result[i] == i;
    CHECK(right);
}

TEST_CASE("task4: short sequences") {
    CHECK(moves("") == 0);
    CHECK(moves("+") == 0);
    CHECK(moves("++") == 1);
    CHECK(moves("+++") == 3);
    CHECK(moves("+++++") == 7);
    CHECK(moves("+++--") == 4);     // after the second '-', 1 of 4 places is used
    CHECK(moves("+++-+-+-") == 3);  // the list stays where it is
    CHECK(moves("+-") == 0);
}

TEST_CASE("task4: random sequences") {
    tira::Random random(4);
    for (int round = 0; round < 300; round++) {
        // The simple way: keep the elements in a list, and count each one that goes to a new list.
        std::string operations;
        std::vector<int> places(1);
        int used = 0;
        long long want = 0;
        auto move_to = [&](std::size_t room) {
            std::vector<int> other(room);
            for (int i = 0; i < used; i++) other[i] = places[i], want++;
            places = other;
        };
        for (int i = random.number(0, 1 + round / 5); i > 0; i--) {
            bool add = used == 0 || random.number(0, 99) < (round % 3 == 0 ? 50 : i % 40 < 20 ? 80 : 20);
            operations += add ? '+' : '-';
            if (add) {
                if (used == static_cast<int>(places.size())) move_to(2 * places.size());
                places[used++] = i;
            } else {
                used--;
                if (places.size() > 1 && 4 * used <= static_cast<int>(places.size())) move_to(places.size() / 2);
            }
        }
        CAPTURE(operations);
        REQUIRE(moves(operations) == want);
    }
}

TEST_CASE("task4: a million operations") {
    tira::large_input("1,000,000 operations");
    // 524,288 elements fill the list. After this, elements come and go at the edge.
    std::string operations(524'288, '+');
    for (int i = 0; i < 200'000; i++) operations += "+-";
    CHECK(moves(operations) == 524'287 + 524'288);
}

static std::string reversed_words(std::string text) {
    reverse_words(text);
    return text;
}

TEST_CASE("task5: short texts") {
    CHECK(reversed_words("we will meet again") == "again meet will we");
    CHECK(reversed_words("one") == "one");
    CHECK(reversed_words("one two") == "two one");
    CHECK(reversed_words("a bc") == "bc a");
    CHECK(reversed_words("") == "");
}

TEST_CASE("task5: random texts") {
    tira::Random random(5);
    for (int round = 0; round < 300; round++) {
        std::string text, want;
        for (int words = random.number(1, 2 + round / 40); words > 0; words--) {
            std::string word = random.text(random.number(1, 2 + round / 60), "abc");
            text = text.empty() ? word : text + " " + word;
            want = want.empty() ? word : word + " " + want;
        }
        CAPTURE(text);
        REQUIRE(reversed_words(text) == want);
    }
}

TEST_CASE("task5: a long text, and the memory") {
    tira::large_input("a text of 1,000,000 characters");
    std::string text = std::string(400'000, 'a');
    for (int i = 0; i < 300'000; i++) text += " b";
    std::string want;
    for (int i = 0; i < 300'000; i++) want += "b ";
    want += std::string(400'000, 'a');
    auto memory = tira::memory_of([&] { reverse_words(text); });
    CHECK((text == want));
    MESSAGE("your function took ", memory.peak, " bytes with new");
    CHECK(memory.peak < 1000);
}

// The longest word as a string of its own. It also checks that the result is a part of the text.
static std::string longest(const std::string& text) {
    std::string_view word = longest_word(text);
    if (!word.empty()) {
        bool inside = std::less_equal<>()(text.data(), word.data()) && std::less_equal<>()(word.data() + word.size(), text.data() + text.size());
        REQUIRE_MESSAGE(inside, "the result has to be a part of the text, not a view of another string");
    }
    return std::string(word);
}

TEST_CASE("task6: short texts") {
    CHECK(longest("we will meet again") == "again");
    CHECK(longest("one two six") == "one");
    CHECK(longest("  many   spaces  here ") == "spaces");
    CHECK(longest("word") == "word");
    CHECK(longest("a bb") == "bb");
    CHECK(longest("") == "");
    CHECK(longest("   ") == "");
}

TEST_CASE("task6: random texts") {
    tira::Random random(6);
    for (int round = 0; round < 300; round++) {
        std::string text = random.text(random.number(0, 1 + round / 8), round % 2 == 0 ? "ab " : "abcde "), want, word;
        for (char c : text + " ") {
            if (c != ' ') {
                word += c;
            } else {
                if (word.size() > want.size()) want = word;
                word.clear();
            }
        }
        CAPTURE(text);
        REQUIRE(longest(text) == want);
    }
}

TEST_CASE("task6: a long text, and the memory") {
    tira::large_input("a text of 1,000,000 characters");
    std::string text = std::string(500'000, 'a') + " " + std::string(499'999, 'b');
    std::string_view word;
    auto memory = tira::memory_of([&] { word = longest_word(text); });
    CHECK(word.size() == 500'000);
    CHECK((word.data() == text.data()));
    MESSAGE("your function took ", memory.peak, " bytes with new");
    CHECK(memory.peak == 0);
}

TEST_CASE("task7: the largest step") {
    CHECK(largest_step({1, 4, 2}) == 3);
    CHECK(largest_step({5, 5}) == 0);
    CHECK(largest_step({-1, 1, -1}) == 2);
    CHECK(largest_step({3}) == 0);
    CHECK(largest_step({}) == 0);
}

TEST_CASE("task7: copies of the first element") {
    for (int k = 0; k <= 100; k++) {
        std::vector<int> numbers = {7, 1, 2}, want = numbers;
        repeat_first(numbers, k);
        want.insert(want.end(), k, 7);
        CAPTURE(k);
        REQUIRE(numbers == want);
    }
}

TEST_CASE("task7: the first word") {
    std::string line = "Emilia Helsinki 42";
    CHECK(std::string(first_word(line)) == "Emilia");
    line = "Karl-Gustav-Emanuel lives in Turku";
    CHECK(std::string(first_word(line)) == "Karl-Gustav-Emanuel");
    line = "word";
    CHECK(std::string(first_word(line)) == "word");
    line = "";
    CHECK(std::string(first_word(line)) == "");
    line = " a space at the beginning";
    CHECK(std::string(first_word(line)) == "");
}

TEST_CASE("task8: short queues") {
    CHECK(final_queue(4, {{1, 3}, {4, 0}}) == std::vector{4, 2, 3, 1});
    CHECK(final_queue(4, {}) == std::vector{1, 2, 3, 4});
    CHECK(final_queue(1, {}) == std::vector{1});
    CHECK(final_queue(2, {{2, 0}}) == std::vector{2, 1});
    CHECK(final_queue(3, {{1, 3}}) == std::vector{2, 3, 1});
    CHECK(final_queue(3, {{2, 1}, {1, 0}, {3, 2}}) == std::vector{1, 2, 3});  // nobody changes the place
}

TEST_CASE("task8: random queues") {
    tira::Random random(8);
    for (int round = 0; round < 300; round++) {
        int n = random.number(1, 2 + round / 20);
        std::vector<int> want(n);
        for (int i = 0; i < n; i++) want[i] = i + 1;
        std::vector<Move> moves;
        std::vector<std::pair<int, int>> as_pairs;
        for (int i = random.number(0, 1 + round / 20); i > 0; i--) {
            int person = random.number(1, n), behind = random.number(0, n);
            if (person == behind) behind = 0;
            moves.push_back({person, behind});
            as_pairs.push_back({person, behind});
            want.erase(std::ranges::find(want, person));
            want.insert(behind == 0 ? want.begin() : std::ranges::find(want, behind) + 1, person);
        }
        CAPTURE(n);
        CAPTURE(as_pairs);
        REQUIRE(final_queue(n, moves) == want);
    }
}

TEST_CASE("task8: a long queue") {
    tira::large_input("1,000,000 people and 1,000,000 moves");
    // Everybody goes to the front, one after the other. This reverses the queue.
    std::vector<Move> moves(1'000'000);
    for (int i = 0; i < 1'000'000; i++) moves[i] = {i + 1, 0};
    auto queue = final_queue(1'000'000, moves);
    REQUIRE(queue.size() == 1'000'000);
    bool right = true;
    for (int i = 0; i < 1'000'000; i++) right = right && queue[i] == 1'000'000 - i;
    CHECK(right);
}
