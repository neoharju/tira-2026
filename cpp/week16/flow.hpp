// The network from the chapter, with Dinic's algorithm. You can use it in your solutions.
#pragma once
#include <algorithm>
#include <cstddef>
#include <vector>

namespace w16 {

// This is larger than all amounts in the tasks.
constexpr long long infinity = 1'000'000'000'000'000'000;

class Network {
public:
    // A network with the nodes 0, 1, ..., n - 1 and without edges.
    explicit Network(int n) : edges_of_(static_cast<std::size_t>(n)) {
        queue_.reserve(static_cast<std::size_t>(n));
    }

    // Adds an edge from a to b. Returns its number: 0 for the first edge, 1 for the second one,
    // and so on.
    int add_edge(int a, int b, long long capacity) {
        edges_of_[static_cast<std::size_t>(a)].push_back(static_cast<int>(edges_.size()));
        edges_.push_back({b, capacity});
        edges_of_[static_cast<std::size_t>(b)].push_back(static_cast<int>(edges_.size()));
        edges_.push_back({a, 0});
        return static_cast<int>(edges_.size() / 2 - 1);
    }

    // Sends as much as possible from the source to the sink. Returns the size of the flow.
    long long max_flow(int source, int sink) {
        if (source == sink) {
            return 0;
        }
        long long total = 0;
        while (find_levels(source, sink)) {
            tried_.assign(edges_of_.size(), 0);
            while (long long added = add_flow(source, sink, infinity)) {
                if (total >= infinity - added) {
                    return infinity;
                }
                total += added;
            }
        }
        return total;
    }

    // How much goes through the edge with this number?
    [[nodiscard]] long long flow(int number) const {
        return edges_[static_cast<std::size_t>(number) * 2 + 1].room;
    }

    // Which nodes can we reach from this node through edges with room? After max_flow, the nodes
    // that we can reach from the source are the first group of a minimum cut.
    [[nodiscard]] std::vector<bool> reachable(int start) const {
        std::vector<bool> result(edges_of_.size());
        result[static_cast<std::size_t>(start)] = true;
        std::vector<int> queue = {start};
        for (std::size_t k = 0; k < queue.size(); k++) {
            for (int i : edges_of_[static_cast<std::size_t>(queue[k])]) {
                auto [to, room] = edges_[static_cast<std::size_t>(i)];
                if (room > 0 && !result[static_cast<std::size_t>(to)]) {
                    result[static_cast<std::size_t>(to)] = true;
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

    struct Frame {
        int node;
        int via_edge;
        long long limit;
        long long pushed;
    };

    // Calculates the levels. Returns false if we can't reach the sink.
    bool find_levels(int source, int sink) {
        level_.assign(edges_of_.size(), -1);
        level_[static_cast<std::size_t>(source)] = 0;
        queue_.clear();
        queue_.push_back(source);
        for (std::size_t k = 0; k < queue_.size(); k++) {
            int node = queue_[k];
            if (level_[static_cast<std::size_t>(sink)] != -1 &&
                level_[static_cast<std::size_t>(node)] >= level_[static_cast<std::size_t>(sink)]) {
                break;
            }
            for (int i : edges_of_[static_cast<std::size_t>(node)]) {
                auto [to, room] = edges_[static_cast<std::size_t>(i)];
                if (room > 0 && level_[static_cast<std::size_t>(to)] == -1) {
                    level_[static_cast<std::size_t>(to)] =
                        level_[static_cast<std::size_t>(node)] + 1;
                    queue_.push_back(to);
                }
            }
        }
        return level_[static_cast<std::size_t>(sink)] != -1;
    }

    // Iteratively pushes a blocking flow from the source to the sink up to `most`.
    long long add_flow(int source, int sink, long long most) {
        stack_.clear();
        stack_.push_back({source, -1, most, 0});
        while (!stack_.empty()) {
            Frame& top = stack_.back();
            long long sent = 0;
            bool finished = false;
            if (top.node == sink) {
                sent = top.limit;
                finished = true;
            } else if (top.pushed == top.limit) {
                sent = top.pushed;
                finished = true;
            } else {
                std::size_t u = static_cast<std::size_t>(top.node);
                std::size_t& arc = tried_[u];
                bool descended = false;
                while (arc < edges_of_[u].size()) {
                    int i = edges_of_[u][arc];
                    auto [to, room] = edges_[static_cast<std::size_t>(i)];
                    if (room > 0 && level_[static_cast<std::size_t>(to)] == level_[u] + 1) {
                        long long cap = std::min(top.limit - top.pushed, room);
                        stack_.push_back({to, i, cap, 0});
                        descended = true;
                        break;
                    }
                    arc++;
                }
                if (!descended) {
                    if (top.via_edge != -1) {
                        level_[u] = -1;
                    }
                    sent = top.pushed;
                    finished = true;
                }
            }
            if (finished) {
                int via = stack_.back().via_edge;
                stack_.pop_back();
                if (stack_.empty()) {
                    return sent;
                }
                Frame& parent = stack_.back();
                if (sent > 0) {
                    edges_[static_cast<std::size_t>(via)].room -= sent;
                    edges_[static_cast<std::size_t>(via ^ 1)].room += sent;
                    parent.pushed += sent;
                }
                if (edges_[static_cast<std::size_t>(via)].room == 0 ||
                    parent.pushed < parent.limit) {
                    tried_[static_cast<std::size_t>(parent.node)]++;
                }
            }
        }
        return 0;
    }

    std::vector<Edge> edges_;                 // each edge, and then its opposite edge
    std::vector<std::vector<int>> edges_of_;  // for each node, positions in edges_
    std::vector<int> level_;
    std::vector<std::size_t> tried_;  // for each node, how many edges we've tried
    std::vector<int> queue_;
    std::vector<Frame> stack_;
};

}  // namespace w16
