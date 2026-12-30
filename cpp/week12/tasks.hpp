// Week 12: the functions and classes that you write. Each task has its own file
// (task1_exchange.hpp and so on). The classes of the tasks 1, 2 and 7 are in header
// files. You can add variables and methods of your own to them, but the tests only
// use the methods that are already there. The type of the trees is in tree.hpp.
#pragma once
#include "task1_exchange.hpp"
#include "task2_download.hpp"
#include "task7_ranking.hpp"
#include "tree.hpp"

#include <memory>
#include <vector>

namespace w12 {

// Task 3. Is this a binary search tree in which all elements are different? The root is
// nullptr if the tree is empty, and then it's a search tree. The values can be any int,
// also the smallest and the largest one.
[[nodiscard]] bool is_search_tree(const Node* root);

// Task 4. The elements of a search tree that are at least low and at most high, from the
// smallest to the largest. The height of the tree is at most 1000.
[[nodiscard]] std::vector<int> between(const Node* root, int low, int high);

// Task 5. Removes x from a search tree. Returns true if x was in the tree. The tree is
// still a search tree afterwards, and it isn't higher than before.
bool erase(std::unique_ptr<Node>& root, int x);

// Task 6. A search tree with these numbers that has the smallest possible height. The
// numbers are sorted and all different. If there are none, the root is nullptr.
[[nodiscard]] std::unique_ptr<Node> balanced_tree(const std::vector<int>& numbers);

// Task 8. The square of the smallest distance between two ships. There are at least two
// ships, and two of them can be at the same place. The coordinates are between
// -1,000,000,000 and 1,000,000,000.
struct Ship {
    int x;
    int y;
};
[[nodiscard]] long long closest(const std::vector<Ship>& ships);

}  // namespace w12
