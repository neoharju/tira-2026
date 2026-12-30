// Week 8: the functions that you write. Each task has its own file
// (task1_people_you_may_know.cpp and so on). The tests are in test.cpp.
#pragma once
#include "graph.hpp"

#include <string>
#include <utility>
#include <vector>

namespace w08 {

// In all graphs, there's at most one edge between two nodes, and no edge from a node to itself.

// Task 1. The person who has the most friends in common with `person`, but isn't their
// friend yet. If there are several, the one with the smallest number. If there's nobody
// like this, -1. The network is large, but each person has only a few friends.
[[nodiscard]] int suggest(const Graph& graph, int person);

// Task 2. A sorted list of everybody who knows the rumour in the end. It begins with the
// person `start`. The people in the list `silent` hear it, but they don't tell it to
// anybody. `start` isn't in this list.
[[nodiscard]] std::vector<int> who_knows(const Graph& graph, int start, const std::vector<int>& silent);

// Task 3. The row that comes first in the order of lists, among all rows that the robot can
// create. Each pair in `swaps` has two places, whose parcels the robot can swap as often as
// we like.
[[nodiscard]] std::vector<int> best_row(const std::vector<int>& parcels, const std::vector<std::pair<int, int>>& swaps);

// Task 4. The team of each student, 1 or 2. Two students with an edge between them are never
// in the same team. The student with the smallest number in each component is in the team 1.
// An empty list if it isn't possible.
[[nodiscard]] std::vector<int> two_teams(const Graph& graph);

// Task 5. The distance from each town to the nearest town in the list `stations`, or -1 if
// there's no way to such a town. All stations are in different towns.
[[nodiscard]] std::vector<int> nearest_station(const Graph& graph, const std::vector<int>& stations);

// Task 6. The number of shortest paths from a to b. If a and b are the same node, it's 1.
// The number of shortest paths from a to any node is at most 10^18.
[[nodiscard]] long long count_shortest_paths(const Graph& graph, int a, int b);

// Task 7. The number of squares of the largest lake, or 0 if there's none. In the map, '~' is
// water and '#' is land, and all rows have the same length. Water that touches the edge of
// the map belongs to the sea.
[[nodiscard]] int largest_lake(const std::vector<std::string>& map);

// Task 8. The smallest number of steps from start to end, if we can turn at most one square
// of a wall into floor. -1 if there's no way. In the maze, '.' is floor and '#' is wall, and
// there's a wall all around it. (We could also destroy a part of this outer wall, but this
// never helps, because there's nothing behind it.)
[[nodiscard]] int shortest_way(const std::vector<std::string>& maze, Square start, Square end);

}  // namespace w08
