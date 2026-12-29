// Week 4: the functions that you write. Each task has its own file
// (task1_in_common.cpp and so on). The tests are in test.cpp.
#pragma once
#include <string>
#include <vector>

namespace w04 {

// Task 1. How many different numbers are in both lists.
[[nodiscard]] int count_common(const std::vector<int>& a, const std::vector<int>& b);

// Task 2. The first word that occurs only once, or an empty string.
[[nodiscard]] std::string first_single(const std::vector<std::string>& words);

// Task 3. The size of the largest group of words that have the same letters. The
// words consist of lowercase letters.
[[nodiscard]] int largest_group(const std::vector<std::string>& words);

// Task 4. The number of pairs whose sum is divisible by k (k >= 1).
[[nodiscard]] long long count_pairs(const std::vector<int>& numbers, int k);

// Task 5. The length of the shortest part that has each song of the playlist at least once.
[[nodiscard]] int shortest_tour(const std::vector<int>& songs);

// Task 6. The length of the longest period with as many characters '+' as '-'.
[[nodiscard]] int longest_balanced(const std::string& days);

// Task 7. A hash table with open addressing. A free place has the value -1, and the
// first place for x is x % N, where N is the size of the table. There's always at
// least one free place.
// insert adds x if it isn't there yet, and returns how many places it has looked at.
int insert(std::vector<int>& table, int x);
[[nodiscard]] bool contains(const std::vector<int>& table, int x);

// Task 8. After how many steps the robot is for the first time at a point where it
// has been before, or -1. The path consists of the characters N, S, E and W.
[[nodiscard]] int first_return(const std::string& path);

}  // namespace w04
