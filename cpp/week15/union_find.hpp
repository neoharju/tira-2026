// The union-find structure from the chapter. You can use it in your solutions.
#pragma once
#include <cstddef>
#include <numeric>
#include <utility>
#include <vector>

namespace w15 {

class UnionFind {
public:
    // At first, each of the nodes 0, 1, ..., n - 1 is a component of its own.
    explicit UnionFind(int n)
        : link_(static_cast<std::size_t>(n)), size_(static_cast<std::size_t>(n), 1) {
        std::ranges::iota(link_, 0);
    }

    // The representative of the component of x.
    [[nodiscard]] int find(int x) {
        while (link_[static_cast<std::size_t>(x)] != x) {
            link_[static_cast<std::size_t>(x)] =
                link_[static_cast<std::size_t>(link_[static_cast<std::size_t>(x)])];
            x = link_[static_cast<std::size_t>(x)];
        }
        return x;
    }

    // Joins two components. Returns false if they were already the same.
    bool join(int a, int b) {
        int small = find(a);
        int large = find(b);
        if (small == large) {
            return false;
        }
        if (size_[static_cast<std::size_t>(small)] > size_[static_cast<std::size_t>(large)]) {
            std::swap(small, large);
        }
        link_[static_cast<std::size_t>(small)] = large;
        size_[static_cast<std::size_t>(large)] += size_[static_cast<std::size_t>(small)];
        return true;
    }

    // The number of nodes in the component of x.
    [[nodiscard]] int size(int x) {
        return size_[static_cast<std::size_t>(find(x))];
    }

private:
    std::vector<int> link_;
    std::vector<int> size_;  // the size of the component, for each representative
};

}  // namespace w15
