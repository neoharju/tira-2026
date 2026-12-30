// A linked list, for task 7.
#pragma once
#include <memory>
#include <utility>
#include <vector>

namespace w06 {

struct Node {
    int value;
    std::unique_ptr<Node> next;  // nullptr in the last node
};

// Makes a list with these values and returns its first node. If there are no values, this is nullptr.
[[nodiscard]] inline std::unique_ptr<Node> make_list(const std::vector<int>& values) {
    std::unique_ptr<Node> first;
    int n = static_cast<int>(values.size());
    for (int i = n - 1; i >= 0; i--) {
        first = std::make_unique<Node>(values[i], std::move(first));
    }
    return first;
}

// The values of a list from the first node to the last one.
[[nodiscard]] inline std::vector<int> values_of(const std::unique_ptr<Node>& first) {
    std::vector<int> values;
    for (const Node* node = first.get(); node != nullptr; node = node->next.get()) {
        values.push_back(node->value);
    }
    return values;
}

// Destroys the nodes one after the other. (Without this loop, a long list would need too many calls inside each other.)
inline void destroy_list(std::unique_ptr<Node> first) {
    while (first != nullptr) {
        auto next = std::move(first->next);
        first = std::move(next);
    }
}

}  // namespace w06
