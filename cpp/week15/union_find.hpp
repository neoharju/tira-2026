// The union-find structure from the chapter. You can use it in your solutions.
#pragma once
#include <utility>
#include <vector>

namespace w15 {

class UnionFind {
public:
    // At first, each of the nodes 0, 1, ..., n - 1 is a component of its own.
    explicit UnionFind(int n) : link_(n), size_(n, 1) {
        for (int i = 0; i < n; i++) {
            link_[i] = i;
        }
    }

    // The representative of the component of x.
    int find(int x) {
        while (link_[x] != x) {
            link_[x] = link_[link_[x]];
            x = link_[x];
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
        if (size_[small] > size_[large]) {
            std::swap(small, large);
        }
        link_[small] = large;
        size_[large] += size_[small];
        return true;
    }

    // The number of nodes in the component of x.
    int size(int x) {
        return size_[find(x)];
    }

private:
    std::vector<int> link_;
    std::vector<int> size_;  // the size of the component, for each representative
};

}  // namespace w15
