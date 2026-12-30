// Week 13: the functions that you write. Each task has its own file (task1_traps.cpp
// and so on). The tests are in test.cpp.
#pragma once
#include "graph.hpp"

#include <optional>
#include <vector>

namespace w13 {

// In all graphs, there's at most one edge from a node to another one, and no edge from a
// node to itself. There can be an edge in each direction between two nodes.

// Task 1. A sorted list of all rooms from which we can't get to any exit. If a room has an
// exit itself, it isn't in the list. The rooms in the list `exits` are all different.
[[nodiscard]] std::vector<int> traps(const Graph& rooms, const std::vector<int>& exits);

// Task 2. The person on each place after this number of beats. In the list `next`, each of the
// numbers 0, 1, ..., n - 1 occurs exactly once. There are between 0 and 10^18 beats.
[[nodiscard]] std::vector<int> after_dance(const std::vector<int>& next, long long beats);

// Task 3. The runners 0, 1, ..., n - 1 from the first to the last, if the photos allow exactly
// one result, and otherwise an empty list. In a photo, nobody can be seen twice.
[[nodiscard]] std::vector<int> results(int n, const std::vector<std::vector<int>>& photos);

// Task 4. The values of all cells. If a cell needs its own value, directly or through other
// cells, it has no value, and the same is true for each cell that uses such a cell. The
// numbers aren't negative, and no value is larger than 10^18.
struct Cell {
    long long number;
    std::vector<int> cells = {};  // the indexes of the cells whose values are added
};
[[nodiscard]] std::vector<std::optional<long long>> calculate(const std::vector<Cell>& cells);

// Task 5. The latest day for each job on which it can begin, so that the renovation still ends
// as early as possible. Each job takes at least one day, and the whole renovation takes at
// most 1,000,000,000 days. No job needs itself, directly or through other jobs.
struct Job {
    int days;
    std::vector<int> needs = {};  // the jobs that have to be finished before this one begins
};
[[nodiscard]] std::vector<int> latest_starts(const std::vector<Job>& jobs);

// Task 6. The number of squares on the longest run. All rows of the map have the same length,
// and there's at least one square. The heights are between 0 and 1,000,000,000.
[[nodiscard]] int longest_run(const std::vector<std::vector<int>>& heights);

// Task 7. The smallest number of people that we have to tell the news ourselves. An edge from
// a to b means that a sends each message to b.
[[nodiscard]] int fewest_people(const Graph& graph);

// Task 8. The largest number of coins that we can collect, if we can choose where we begin.
// Each crossing has between 0 and 1,000,000,000 coins.
[[nodiscard]] long long most_coins(const Graph& streets, const std::vector<int>& coins);

}  // namespace w13
