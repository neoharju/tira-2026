// Week 7: the functions that you write. Each task has its own file
// (task1_leaves.cpp and so on). The tests are in test.cpp.
#pragma once
#include "tree.hpp"

#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace w07 {

// The height of a tree in the tests is at most 1,000, so recursion is no problem.

// Task 1. The sum of the values of all leaves. A tree with only one node is a leaf.
[[nodiscard]] long long leaf_sum(const Node& tree);

// Task 2. The number of minutes until everybody knows the news, if everybody chooses the
// best order for their calls. The boss knows it at the beginning. The values of the nodes
// have no meaning here.
[[nodiscard]] int minutes(const Node& boss);

// Task 3. The largest number of nodes that have the same depth.
[[nodiscard]] int widest_level(const Node& tree);

// Task 4. The name of the lowest person whose subtree has both a and b in it.
// All names are different, and a and b are in the tree.
[[nodiscard]] std::string common_boss(const Employee& boss, const std::string& a, const std::string& b);

// Task 5. The tree of a text such as 1(4(3, 7), 5, 2(6)). There is always exactly one
// space after a comma, and there are no other spaces.
[[nodiscard]] Node read_tree(std::string_view text);

// Task 6. How much water there is at the place 0, which is at the sea. The water of the
// place i flows to the place next[i] < i, but at most limit[i] units of it. The river can
// have a million places, one after the other.
[[nodiscard]] long long water_at_sea(const std::vector<int>& next, const std::vector<int>& rain, const std::vector<int>& limit);

// Task 7. In how many ways can the guests 0, 1, ..., n - 1 sit at a round table, if the
// guest 0 always sits on the first chair? Two guests with a quarrel can't be neighbours.
// 3 <= n <= 14.
[[nodiscard]] int count_seatings(int n, const std::vector<std::pair<int, int>>& quarrels);

// Task 8. The numbers from 1 to n in a row, so that the sum of any two neighbours is a
// square number. The first such row in the order of lists, or an empty list. 1 <= n <= 36.
[[nodiscard]] std::vector<int> square_row(int n);

}  // namespace w07
