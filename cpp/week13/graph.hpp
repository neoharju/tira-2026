// The directed graphs of week 13.
#pragma once
#include <cstddef>
#include <utility>
#include <vector>

namespace w13 {

// A graph with the nodes 0, 1, ..., n - 1. An edge (a, b) goes from a to b, but not back.
class Graph {
public:
    Graph(int n, const std::vector<std::pair<int, int>>& edges)
        : neighbours_(static_cast<std::size_t>(n)) {
        std::vector<std::size_t> degree(static_cast<std::size_t>(n));
        for (auto [a, b] : edges) {
            degree[static_cast<std::size_t>(a)]++;
        }
        for (std::size_t i = 0; i < neighbours_.size(); i++) {
            neighbours_[i].reserve(degree[i]);
        }
        for (auto [a, b] : edges) {
            neighbours_[static_cast<std::size_t>(a)].push_back(b);
        }
    }

    // The number of nodes.
    [[nodiscard]] int size() const {
        return static_cast<int>(neighbours_.size());
    }

    // The nodes to which there's an edge from this node.
    [[nodiscard]] const std::vector<int>& neighbours(int node) const {
        return neighbours_[static_cast<std::size_t>(node)];
    }

private:
    std::vector<std::vector<int>> neighbours_;
};

}  // namespace w13
