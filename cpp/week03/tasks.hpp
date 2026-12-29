// Week 3: the functions that you write. Each task has its own file
// (task1_waiting_time.cpp and so on). The tests are in test.cpp.
#pragma once
#include <string>
#include <vector>

namespace w03 {

// Task 1. The largest profit if there are at least k days (k >= 1) from the day of
// buying to the day of selling, or 0.
[[nodiscard]] int best_profit(const std::vector<int>& prices, int k);

// Task 2. The largest total profit with at most two trades, one after the other.
[[nodiscard]] int best_two_trades(const std::vector<int>& prices);

// Task 3. For each problem in ideas.hpp, a list for which the fast function gives
// a wrong answer. It has at most 6 numbers, and they are from -10 to 10.
[[nodiscard]] std::vector<int> counterexample_1();
[[nodiscard]] std::vector<int> counterexample_2();
[[nodiscard]] std::vector<int> counterexample_3();

// Task 4. In how many ways we can read "cat" in the text if we skip letters.
[[nodiscard]] long long count_cats(const std::string& text);

// Task 5. The smallest possible difference between the sum of the first boxes and
// the sum of the others. The weights are positive.
[[nodiscard]] long long fair_split(const std::vector<int>& weights);

// Task 6. For each period, the number of days with at least `limit` millimetres.
// Both days, `first` and `last`, belong to the period.
struct Period {
    int first;
    int last;
};
[[nodiscard]] std::vector<int> rainy_days(const std::vector<int>& rain, int limit, const std::vector<Period>& periods);

// Task 7. The length of the longest streak with at most k characters '.' in it.
[[nodiscard]] int longest_streak(const std::string& days, int k);

// Task 8. The number of sublists whose largest element is x.
[[nodiscard]] long long count_with_max(const std::vector<int>& numbers, int x);

}  // namespace w03
