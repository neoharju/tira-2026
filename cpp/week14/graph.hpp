// The weighted graphs of week 14.
#pragma once
#include <cstddef>
#include <vector>

namespace w14 {

// An edge goes from one node to another, but not back.
struct Edge {
    int from;
    int to;
    int weight;
};

// A graph with the nodes 0, 1, ..., n - 1. The tasks give you a list of edges, and you can
// create a Graph from it if you need the edges of a certain node.
class Graph {
public:
    Graph(int n, const std::vector<Edge>& edges) : edges_(static_cast<std::size_t>(n)) {
        std::vector<std::size_t> degree(static_cast<std::size_t>(n));
        for (Edge edge : edges) {
            degree[static_cast<std::size_t>(edge.from)]++;
        }
        for (std::size_t i = 0; i < edges_.size(); i++) {
            edges_[i].reserve(degree[i]);
        }
        for (Edge edge : edges) {
            edges_[static_cast<std::size_t>(edge.from)].push_back(edge);
        }
    }

    // The number of nodes.
    [[nodiscard]] int size() const {
        return static_cast<int>(edges_.size());
    }

    // The edges that begin at this node.
    [[nodiscard]] const std::vector<Edge>& edges(int node) const {
        return edges_[static_cast<std::size_t>(node)];
    }

private:
    std::vector<std::vector<Edge>> edges_;
};

}  // namespace w14
