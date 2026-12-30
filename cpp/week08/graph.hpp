// The graphs and maps of week 8.
#pragma once
#include <span>
#include <utility>
#include <vector>

namespace w08 {

// A graph with the nodes 0, 1, ..., n - 1. Each edge goes in both directions.
class Graph {
public:
    Graph(int n, const std::vector<std::pair<int, int>>& edges) : neighbours_(n) {
        for (auto [a, b] : edges) {
            neighbours_[a].push_back(b);
            neighbours_[b].push_back(a);
        }
    }

    // The number of nodes.
    [[nodiscard]] int size() const {
        return static_cast<int>(neighbours_.size());
    }

    [[nodiscard]] std::span<const int> neighbours(int node) const {
        return neighbours_[node];
    }

private:
    std::vector<std::vector<int>> neighbours_;
};

// A square of a maze: the row y and the column x. Both begin with 0.
struct Square {
    int y;
    int x;
};

}  // namespace w08
