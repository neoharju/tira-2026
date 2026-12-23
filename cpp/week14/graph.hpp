// The weighted graphs of week 14.
#pragma once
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
    Graph(int n, const std::vector<Edge>& edges) : edges_(n) {
        for (Edge edge : edges) {
            edges_[edge.from].push_back(edge);
        }
    }

    // The number of nodes.
    int size() const {
        return edges_.size();
    }

    // The edges that begin at this node.
    const std::vector<Edge>& edges(int node) const {
        return edges_[node];
    }

private:
    std::vector<std::vector<Edge>> edges_;
};

}  // namespace w14
