// The tests of week 6. To run the tests of one task: ./w06_test -tc="task3*"
//
// CHECK goes on after a wrong answer, and REQUIRE stops the test case. The random
// tests call the methods in a random order, and they compare your class with a
// simple and slow one. They begin with only a few calls, and they show you the
// calls if there is a difference.
#include "tasks.hpp"
#include "testing.hpp"

#include <algorithm>
#include <deque>
#include <map>
#include <set>
#include <stdexcept>
#include <string>
#include <vector>

using namespace w06;

TEST_CASE("task1: a few changes") {
    Editor editor;
    CHECK(editor.text() == "");
    editor.type('a');
    editor.type('b');
    CHECK(editor.text() == "ab");
    editor.erase();
    CHECK(editor.text() == "a");
    editor.undo();
    CHECK(editor.text() == "ab");
    editor.undo();
    CHECK(editor.text() == "a");
    editor.redo();
    CHECK(editor.text() == "ab");
    editor.redo();
    CHECK(editor.text() == "a");
    editor.redo();
    CHECK(editor.text() == "a");
}

TEST_CASE("task1: a change after undo") {
    Editor editor;
    editor.type('a');
    editor.type('b');
    editor.undo();
    editor.type('c');
    CHECK(editor.text() == "ac");
    editor.redo();  // the b is lost
    CHECK(editor.text() == "ac");
    editor.undo();
    editor.undo();
    CHECK(editor.text() == "");
    editor.undo();
    CHECK(editor.text() == "");
    editor.erase();  // this changes nothing, so redo is still possible
    editor.redo();
    editor.redo();
    CHECK(editor.text() == "ac");
}

TEST_CASE("task1: random calls") {
    tira::Random random(1);
    for (int round = 0; round < 400; round++) {
        Editor editor;
        // The simple version stores each text. `now` is the present one.
        std::vector<std::string> texts = {""};
        int now = 0;
        std::vector<std::string> calls;
        int length = random.number(1, 3 + round / 4);
        for (int i = 0; i < length; i++) {
            int kind = static_cast<int>(random.number(0, 9));
            if (kind < 4) {
                char c = random.text(1, "abc")[0];
                calls.push_back(std::string("type ") + c);
                editor.type(c);
                texts.resize(now + 1);
                texts.push_back(texts[now] + c);
                now++;
            } else if (kind < 6) {
                calls.push_back("erase");
                editor.erase();
                if (!texts[now].empty()) {
                    texts.resize(now + 1);
                    texts.push_back(texts[now].substr(0, texts[now].size() - 1));
                    now++;
                }
            } else if (kind < 8) {
                calls.push_back("undo");
                editor.undo();
                if (now > 0) now--;
            } else {
                calls.push_back("redo");
                editor.redo();
                if (now + 1 < static_cast<int>(texts.size())) now++;
            }
            CAPTURE(calls);
            REQUIRE(editor.text() == texts[now]);
        }
    }
}

TEST_CASE("task1: a long text") {
    // First only 3,000 characters. If the editor kept a copy of the text for each change, this would be about 4 megabytes.
    auto memory = tira::memory_of([] {
        Editor small;
        for (int i = 0; i < 3'000; i++) small.type('a');
    });
    REQUIRE(memory.peak <= 500'000);

    tira::large_input("a text of 1,000,000 characters, and undo and redo for all of them");
    Editor editor;
    std::string want;
    for (int i = 0; i < 1'000'000; i++) {
        want += static_cast<char>('a' + i % 26);
        editor.type(want.back());
    }
    for (int i = 0; i < 1'000'000; i++) editor.undo();
    CHECK(editor.text() == "");
    for (int i = 0; i < 1'000'000; i++) editor.redo();
    CHECK((editor.text() == want));
    for (int i = 0; i < 500'000; i++) {
        editor.erase();
        editor.undo();
    }
    CHECK((editor.text() == want));
}

TEST_CASE("task2: a short queue") {
    Queue<int> queue;
    CHECK(queue.size() == 0);
    queue.push(1);
    queue.push(2);
    CHECK(queue.size() == 2);
    CHECK(queue.front() == 1);
    queue.pop();
    queue.push(3);
    CHECK(queue.front() == 2);
    queue.pop();
    CHECK(queue.front() == 3);
    queue.pop();
    CHECK(queue.size() == 0);
}

TEST_CASE("task2: an empty queue") {
    Queue<std::string> queue;
    CHECK_THROWS_AS(static_cast<void>(queue.front()), std::out_of_range);
    CHECK_THROWS_AS(queue.pop(), std::out_of_range);
    queue.push("Ada");
    CHECK(queue.front() == "Ada");
    queue.pop();
    CHECK_THROWS_AS(static_cast<void>(queue.front()), std::out_of_range);
    CHECK_THROWS_AS(queue.pop(), std::out_of_range);
    CHECK(queue.size() == 0);
}

TEST_CASE("task2: random calls") {
    tira::Random random(2);
    for (int round = 0; round < 400; round++) {
        Queue<std::string> queue;
        std::deque<std::string> want;
        std::vector<std::string> calls;
        int length = random.number(1, 4 + round / 4);
        for (int i = 0; i < length; i++) {
            if (want.empty() || random.number(0, 9) < 5) {
                std::string x = random.text(2, "abcde");
                calls.push_back("push " + x);
                queue.push(x);
                want.push_back(x);
            } else {
                calls.push_back("pop");
                queue.pop();
                want.pop_front();
            }
            CAPTURE(calls);
            REQUIRE(queue.size() == static_cast<int>(want.size()));
            // Sometimes nobody looks at the front between two calls.
            if (!want.empty() && random.number(0, 1) == 0) {
                calls.push_back("front");
                REQUIRE(queue.front() == want.front());
            }
        }
    }
}

TEST_CASE("task2: a long queue") {
    tira::large_input("a queue with 500,000 elements, and then 1,000,000 times push and pop");
    Queue<int> queue;
    for (int i = 0; i < 500'000; i++) queue.push(i);
    int wrong = 0;
    for (int i = 0; i < 1'000'000; i++) {
        wrong += queue.front() != i;
        queue.pop();
        queue.push(500'000 + i);
    }
    CHECK(wrong == 0);
    CHECK(queue.size() == 500'000);
}

namespace {
template <class Structure>
std::vector<int> wagons(const Structure& train) {
    std::vector<int> result;
    for (int i = 0; i < train.size(); i++) result.push_back(train.wagon(i));
    return result;
}
}  // namespace

TEST_CASE("task3: a short train") {
    Train train;
    CHECK(train.size() == 0);
    train.turn();
    train.add(1);
    train.add(2);
    CHECK(wagons(train) == std::vector<int>{1, 2});
    train.turn();
    CHECK(wagons(train) == std::vector<int>{2, 1});
    train.add(3);
    CHECK(wagons(train) == std::vector<int>{2, 1, 3});
    train.turn();
    train.turn();
    CHECK(wagons(train) == std::vector<int>{2, 1, 3});
    train.turn();
    train.add(4);
    CHECK(wagons(train) == std::vector<int>{3, 1, 2, 4});
    CHECK(train.wagon(3) == 4);
}

TEST_CASE("task3: random calls") {
    tira::Random random(3);
    for (int round = 0; round < 400; round++) {
        Train train;
        std::vector<int> want;
        std::vector<std::string> calls;
        int length = random.number(1, 3 + round / 8);
        for (int i = 0; i < length; i++) {
            if (random.number(0, 2) > 0) {
                int x = static_cast<int>(random.number(1, 99));
                calls.push_back("add " + std::to_string(x));
                train.add(x);
                want.push_back(x);
            } else {
                calls.push_back("turn");
                train.turn();
                std::ranges::reverse(want);
            }
            CAPTURE(calls);
            REQUIRE(wagons(train) == want);
        }
    }
}

TEST_CASE("task3: a long train") {
    tira::large_input("1,000,000 wagons, and the train turns after each of them");
    Train train;
    for (int i = 0; i < 1'000'000; i++) {
        train.add(i);
        train.turn();
    }
    // Now the last wagon is at the front, the one before it at the back, and so on.
    CHECK(train.size() == 1'000'000);
    int wrong = 0;
    for (int i = 0; i < 500'000; i++) {
        wrong += train.wagon(i) != 999'999 - 2 * i;
        wrong += train.wagon(999'999 - i) != 999'998 - 2 * i;
    }
    CHECK(wrong == 0);
}

TEST_CASE("task4: a small shop") {
    Prices prices(4);
    CHECK(prices.get(0) == 0);
    prices.set(2, 15);
    CHECK(prices.get(2) == 15);
    CHECK(prices.get(3) == 0);
    prices.set_all(10);
    CHECK(prices.get(2) == 10);
    CHECK(prices.get(3) == 10);
    prices.set(3, 7);
    CHECK(prices.get(3) == 7);
    CHECK(prices.get(2) == 10);
    prices.set_all(10);
    CHECK(prices.get(3) == 10);
    prices.set_all(0);
    prices.set(0, 1);
    CHECK(prices.get(0) == 1);
    CHECK(prices.get(1) == 0);
}

TEST_CASE("task4: random calls") {
    tira::Random random(4);
    for (int round = 0; round < 400; round++) {
        int n = static_cast<int>(random.number(1, 2 + round / 40));
        Prices prices(n);
        std::vector<int> want(n);
        std::vector<std::string> calls = {"n = " + std::to_string(n)};
        int length = random.number(1, 3 + round / 4);
        for (int k = 0; k < length; k++) {
            int price = static_cast<int>(random.number(0, 5));
            if (random.number(0, 3) > 0) {
                int i = static_cast<int>(random.number(0, n - 1));
                calls.push_back("set " + std::to_string(i) + " " + std::to_string(price));
                prices.set(i, price);
                want[i] = price;
            } else {
                calls.push_back("set_all " + std::to_string(price));
                prices.set_all(price);
                want.assign(n, price);
            }
            std::vector<int> got(n);
            for (int i = 0; i < n; i++) got[i] = prices.get(i);
            CAPTURE(calls);
            REQUIRE(got == want);
        }
    }
}

TEST_CASE("task4: a large shop") {
    tira::large_input("1,000,000 products and 1,000,000 calls of set_all");
    int n = 1'000'000;
    Prices prices(n);
    int wrong = 0;
    for (int i = 0; i < n; i++) {
        prices.set(i, 7);
        prices.set_all(i + 10);
        wrong += prices.get(i) != i + 10;
        wrong += prices.get(n - 1 - i) != i + 10;
    }
    CHECK(wrong == 0);
}

TEST_CASE("task5: a few votes") {
    Votes votes;
    CHECK(votes.most_votes() == 0);
    votes.vote("Aino");
    votes.vote("Emil");
    CHECK(votes.most_votes() == 1);
    votes.vote("Aino");
    CHECK(votes.most_votes() == 2);
    votes.vote("Emil");
    votes.take_back("Aino");
    CHECK(votes.most_votes() == 2);
    votes.take_back("Emil");
    CHECK(votes.most_votes() == 1);
    votes.take_back("Emil");
    votes.take_back("Aino");
    CHECK(votes.most_votes() == 0);
    votes.vote("Aino");
    CHECK(votes.most_votes() == 1);
}

TEST_CASE("task5: random calls") {
    tira::Random random(5);
    for (int round = 0; round < 400; round++) {
        Votes votes;
        std::map<std::string, int> want;
        std::vector<std::string> calls;
        int length = random.number(1, 4 + round / 4);
        for (int i = 0; i < length; i++) {
            std::string name = random.text(1, "ABCDE");
            if (want[name] > 0 && random.number(0, 9) < 6) {
                calls.push_back("take_back " + name);
                votes.take_back(name);
                want[name]--;
            } else {
                calls.push_back("vote " + name);
                votes.vote(name);
                want[name]++;
            }
            int most = 0;
            for (const auto& [_, count] : want) most = std::max(most, count);
            CAPTURE(calls);
            REQUIRE(votes.most_votes() == most);
        }
    }
}

TEST_CASE("task5: many names") {
    tira::large_input("200,000 names, and 1,000,000 times the first one loses a vote and gets it back");
    Votes votes;
    for (int i = 0; i < 200'000; i++) votes.vote("name" + std::to_string(i));
    std::string leader = "name0";
    votes.vote(leader);
    int wrong = 0;
    for (int i = 0; i < 1'000'000; i++) {
        votes.take_back(leader);
        wrong += votes.most_votes() != 1;
        votes.vote(leader);
        wrong += votes.most_votes() != 2;
    }
    CHECK(wrong == 0);
}

namespace {
// The names in the hat in alphabetical order. A name that is at two indexes is there twice.
std::vector<std::string> names_in(const Hat& hat) {
    std::vector<std::string> names;
    for (int i = 0; i < hat.size(); i++) names.push_back(hat.name(i));
    std::ranges::sort(names);
    return names;
}
}  // namespace

TEST_CASE("task6: a few names") {
    using Names = std::vector<std::string>;
    Hat hat;
    CHECK(hat.size() == 0);
    hat.take_out("Aino");
    CHECK(hat.size() == 0);
    hat.put("Aino");
    hat.put("Emil");
    hat.put("Aino");
    CHECK(names_in(hat) == Names{"Aino", "Emil"});
    hat.put("Olga");
    hat.take_out("Emil");
    CHECK(names_in(hat) == Names{"Aino", "Olga"});
    hat.take_out("Olga");
    hat.take_out("Olga");
    CHECK(names_in(hat) == Names{"Aino"});
    hat.take_out("Aino");
    CHECK(names_in(hat) == Names{});
    hat.put("Emil");
    CHECK(names_in(hat) == Names{"Emil"});
}

TEST_CASE("task6: random calls") {
    tira::Random random(6);
    for (int round = 0; round < 400; round++) {
        Hat hat;
        std::set<std::string> want;
        std::vector<std::string> calls;
        int length = random.number(1, 4 + round / 4);
        for (int i = 0; i < length; i++) {
            std::string name = random.text(1, "ABCDEFGH");
            if (random.number(0, 1) == 0) {
                calls.push_back("take_out " + name);
                hat.take_out(name);
                want.erase(name);
            } else {
                calls.push_back("put " + name);
                hat.put(name);
                want.insert(name);
            }
            CAPTURE(calls);
            REQUIRE(names_in(hat) == std::vector<std::string>(want.begin(), want.end()));
        }
    }
}

TEST_CASE("task6: many names") {
    tira::large_input("500,000 names, and then each of them leaves the hat");
    Hat hat;
    for (int i = 0; i < 500'000; i++) hat.put("name" + std::to_string(i));
    CHECK(hat.size() == 500'000);
    int wrong = 0;
    for (int i = 0; i < 500'000; i++) {
        hat.take_out("name" + std::to_string(i));
        wrong += hat.size() != 499'999 - i;
        if (hat.size() > 0) wrong += hat.name(hat.size() / 2).empty();
    }
    CHECK(wrong == 0);
}

TEST_CASE("task7: short lists") {
    for (std::vector<int> values : {std::vector<int>{}, {5}, {1, 2}, {1, 2, 3}, {4, 4, 7, 1}}) {
        CAPTURE(values);
        auto turned = turn_round(make_list(values));
        std::ranges::reverse(values);
        CHECK(values_of(turned) == values);
    }
}

TEST_CASE("task7: the same nodes") {
    // The function should change the pointers, and not the values. So the first node
    // of the old list has to be the last node of the new one, and so on.
    auto first = make_list({10, 20, 30, 40, 50});
    std::vector<const Node*> before, after;
    for (const Node* node = first.get(); node != nullptr; node = node->next.get()) before.push_back(node);
    std::unique_ptr<Node> turned;
    auto memory = tira::memory_of([&] { turned = turn_round(std::move(first)); });
    CHECK(memory.allocations == 0);
    for (const Node* node = turned.get(); node != nullptr; node = node->next.get()) after.push_back(node);
    std::ranges::reverse(before);
    CHECK((after == before));
    CHECK(values_of(turned) == std::vector<int>{50, 40, 30, 20, 10});
}

TEST_CASE("task7: a long list") {
    tira::large_input("a list with 1,000,000 nodes");
    std::vector<int> values = tira::Random(7).numbers(1'000'000, 1, 1'000'000);
    auto turned = turn_round(make_list(values));
    std::ranges::reverse(values);
    CHECK((values_of(turned) == values));
    destroy_list(std::move(turned));
}

TEST_CASE("task8: a few versions") {
    History history;
    CHECK(history.push(0, 5) == 1);
    CHECK(history.push(1, 7) == 2);
    CHECK(history.push(1, 9) == 3);
    CHECK(history.top(1) == 5);
    CHECK(history.top(2) == 7);
    CHECK(history.top(3) == 9);
    CHECK(history.pop(3) == 4);
    CHECK(history.top(4) == 5);
    CHECK(history.pop(4) == 5);
    CHECK(history.push(5, 1) == 6);
    CHECK(history.top(6) == 1);
    CHECK(history.top(2) == 7);
    CHECK(history.push(2, 8) == 7);
    CHECK(history.pop(7) == 8);
    CHECK(history.top(8) == 7);
    CHECK(history.top(7) == 8);
}

TEST_CASE("task8: random calls") {
    tira::Random random(8);
    for (int round = 0; round < 400; round++) {
        History history;
        std::vector<std::vector<int>> want = {{}};
        std::vector<std::string> calls;
        int length = random.number(1, 4 + round / 8);
        for (int i = 0; i < length; i++) {
            int version = static_cast<int>(random.number(std::max<int>(0, static_cast<int>(want.size()) - 6), static_cast<int>(want.size()) - 1));
            std::vector<int> next = want[version];
            int number = 0;
            if (next.empty() || random.number(0, 9) < 6) {
                int x = static_cast<int>(random.number(1, 99));
                calls.push_back("push " + std::to_string(version) + " " + std::to_string(x));
                number = history.push(version, x);
                next.push_back(x);
            } else {
                calls.push_back("pop " + std::to_string(version));
                number = history.pop(version);
                next.pop_back();
            }
            want.push_back(next);
            CAPTURE(calls);
            REQUIRE(number == static_cast<int>(want.size()) - 1);
            // All versions, also the old ones.
            std::vector<int> got_tops, want_tops;
            for (std::size_t v = 0; v < want.size(); v++) {
                if (!want[v].empty()) {
                    got_tops.push_back(history.top(static_cast<int>(v)));
                    want_tops.push_back(want[v].back());
                }
            }
            REQUIRE(got_tops == want_tops);
        }
    }
}

TEST_CASE("task8: a long history") {
    // First only 3,000 versions. If each version had a copy of the stack, this would be about 18 megabytes.
    auto memory = tira::memory_of([] {
        History history;
        for (int i = 0; i < 3'000; i++) history.push(i, i);
    });
    REQUIRE(memory.peak <= 500'000);

    tira::large_input("a stack with 1,000,000 elements, and then 1,000,000 new versions");
    int n = 1'000'000;
    History history;
    for (int i = 0; i < n; i++) history.push(i, i);
    int version = n, wrong = 0;
    for (int i = 0; i < n; i++) {
        wrong += history.top(version) != n - 1 - i;
        version = history.pop(version);
    }
    // The old versions are still there.
    for (int i = 1; i <= n; i++) wrong += history.top(i) != i - 1;
    CHECK(wrong == 0);
}
