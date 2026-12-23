// The directed graphs of week 13.
#pragma once
#include <utility>
#include <vector>

namespace w13 {

// A graph with the nodes 0, 1, ..., n - 1. An edge (a, b) goes from a to b, but not back.
class Graph {
public:
    Graph(int n, const std::vector<std::pair<int, int>>& edges) : neighbours_(n) {
        for (auto [a, b] : edges) {
            neighbours_[a].push_back(b);
        }
    }

    // The number of nodes.
    int size() const {
        return neighbours_.size();
    }

    // The nodes to which there's an edge from this node.
    const std::vector<int>& neighbours(int node) const {
        return neighbours_[node];
    }

private:
    std::vector<std::vector<int>> neighbours_;
};

}  // namespace w13
