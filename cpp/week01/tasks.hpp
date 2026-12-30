// Week 1: the functions that you write. Each task has its own file
// (task1_count_odd.cpp and so on). The tests are in test.cpp.
#pragma once
#include <string>
#include <vector>

namespace w01 {

// Task 1. How many of the numbers are odd. The numbers can be negative.
[[nodiscard]] int count_odd(const std::vector<int>& numbers);

// Task 2. The average of the numbers, rounded down to an integer. The list has
// at least one number.
[[nodiscard]] int average(const std::vector<int>& numbers);

// Task 3. The length of the longest sequence of 'x' characters without a gap.
[[nodiscard]] int longest_streak(const std::string& days);

// Task 4. The sum a + b. The numbers have up to a million digits.
[[nodiscard]] std::string add(const std::string& a, const std::string& b);

// Task 5. How many times each of the three loops of the task runs count++.
[[nodiscard]] long long rounds_a(long long n);
[[nodiscard]] long long rounds_b(long long n);
[[nodiscard]] long long rounds_c(long long n);

// Task 6. How many people see the stage. heights[0] stands closest to it, and all
// heights are positive.
[[nodiscard]] int visible(const std::vector<int>& heights);

// Task 7. result[i] is the largest difference between two of the numbers
// numbers[0], ..., numbers[i].
[[nodiscard]] std::vector<int> range_so_far(const std::vector<int>& numbers);

// Task 8. The candidate that has more than half of the votes, with O(1) memory.
[[nodiscard]] int majority(const std::vector<int>& votes);

}  // namespace w01
