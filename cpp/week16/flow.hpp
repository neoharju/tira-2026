// The network from the chapter, with Dinic's algorithm. You can use it in your solutions.
#pragma once
#include <algorithm>
#include <vector>

namespace w16 {

// This is larger than all amounts in the tasks.
constexpr long long infinity = 1'000'000'000'000'000'000;

class Network {
public:
    // A network with the nodes 0, 1, ..., n - 1 and without edges.
    explicit Network(int n) : edges_of_(n) {}

    // Adds an edge from a to b. Returns its number: 0 for the first edge, 1 for the second one,
    // and so on.
    int add_edge(int a, int b, long long capacity) {
        edges_of_[a].push_back(edges_.size());
        edges_.push_back({b, capacity});
        edges_of_[b].push_back(edges_.size());
        edges_.push_back({a, 0});
        return edges_.size() / 2 - 1;
    }

    // Sends as much as possible from the source to the sink. Returns the size of the flow.
    long long max_flow(int source, int sink) {
        if (source == sink) {
            return 0;
        }
        long long total = 0;
        while (find_levels(source, sink)) {
            tried_.assign(edges_of_.size(), 0);
            long long added = add_flow(source, sink, infinity);
            while (added > 0) {
                total += added;
                added = add_flow(source, sink, infinity);
            }
        }
        return total;
    }

    // How much goes through the edge with this number?
    long long flow(int number) const {
        return edges_[2 * number + 1].room;
    }

    // Which nodes can we reach from this node through edges with room? After max_flow, the nodes
    // that we can reach from the source are the first group of a minimum cut.
    std::vector<bool> reachable(int start) const {
        std::vector<bool> result(edges_of_.size());
        result[start] = true;
        std::vector<int> queue = {start};
        for (int k = 0; k < queue.size(); k++) {
            for (int i : edges_of_[queue[k]]) {
                auto [to, room] = edges_[i];
                if (room > 0 && !result[to]) {
                    result[to] = true;
                    queue.push_back(to);
                }
            }
        }
        return result;
    }

private:
    struct Edge {
        int to;
        long long room;  // how much more can go through this edge
    };

    // Calculates the levels. Returns false if we can't reach the sink.
    bool find_levels(int source, int sink) {
        level_.assign(edges_of_.size(), -1);
        level_[source] = 0;
        std::vector<int> queue = {source};
        for (int k = 0; k < queue.size(); k++) {
            int node = queue[k];
            for (int i : edges_of_[node]) {
                auto [to, room] = edges_[i];
                if (room > 0 && level_[to] == -1) {
                    level_[to] = level_[node] + 1;
                    queue.push_back(to);
                }
            }
        }
        return level_[sink] != -1;
    }

    // Looks for a path from the node to the sink, and sends at most `most` along it.
    long long add_flow(int node, int sink, long long most) {
        if (node == sink) {
            return most;
        }
        while (tried_[node] < edges_of_[node].size()) {
            int i = edges_of_[node][tried_[node]];
            auto [to, room] = edges_[i];
            if (room > 0 && level_[to] == level_[node] + 1) {
                long long added = add_flow(to, sink, std::min(most, room));
                if (added > 0) {
                    edges_[i].room -= added;
                    edges_[i ^ 1].room += added;
                    return added;
                }
            }
            tried_[node]++;
        }
        return 0;
    }

    std::vector<Edge> edges_;                 // each edge, and then its opposite edge
    std::vector<std::vector<int>> edges_of_;  // for each node, positions in edges_
    std::vector<int> level_;
    std::vector<int> tried_;  // for each node, how many edges we've tried
};

}  // namespace w16
