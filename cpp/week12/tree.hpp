// The trees of week 12.
#pragma once
#include <charconv>
#include <cstddef>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <system_error>
#include <vector>

namespace w12 {

// A node of a tree with at most two children. If there's no child, its pointer is nullptr.
struct Node {
    int value;
    std::unique_ptr<Node> left = nullptr;
    std::unique_ptr<Node> right = nullptr;
};

// The tree as a text, so that you can print it. For example, "5(3(2,),8)" has the root 5
// with the children 3 and 8, and 2 is the left child of 3.
[[nodiscard]] inline std::string to_text(const Node* root) {
    if (root == nullptr) {
        return "";
    }
    struct Item {
        const Node* node;
        char token;
    };
    std::string out;
    std::vector<Item> stack = {{root, '\0'}};
    char buffer[16];
    while (!stack.empty()) {
        auto [node, token] = stack.back();
        stack.pop_back();
        if (token != '\0') {
            out.push_back(token);
            continue;
        }
        if (node == nullptr) {
            continue;
        }
        const auto [ptr, ec] = std::to_chars(buffer, buffer + sizeof(buffer), node->value);
        if (ec == std::errc{}) {
            out.append(buffer, ptr);
        }
        if (node->left != nullptr || node->right != nullptr) {
            out.push_back('(');
            stack.push_back({nullptr, ')'});
            stack.push_back({node->right.get(), '\0'});
            stack.push_back({nullptr, ','});
            stack.push_back({node->left.get(), '\0'});
        }
    }
    return out;
}

// Reads the subtree that begins at `input` and advances `input` past it.
inline std::unique_ptr<Node> read_node(std::string_view& input) {
    if (input.empty() || input.front() == ',' || input.front() == ')') {
        return nullptr;
    }
    int value = 0;
    const auto [ptr, ec] = std::from_chars(input.data(), input.data() + input.size(), value);
    if (ec != std::errc{}) {
        throw std::invalid_argument("Invalid integer in tree description");
    }
    input.remove_prefix(static_cast<std::size_t>(ptr - input.data()));
    std::unique_ptr<Node> node = std::make_unique<Node>(value);
    if (!input.empty() && input.front() == '(') {
        input.remove_prefix(1);
        node->left = read_node(input);
        if (input.empty() || input.front() != ',') {
            throw std::invalid_argument("Expected ',' in tree description");
        }
        input.remove_prefix(1);
        node->right = read_node(input);
        if (input.empty() || input.front() != ')') {
            throw std::invalid_argument("Expected ')' in tree description");
        }
        input.remove_prefix(1);
    }
    return node;
}

// The opposite of to_text.
[[nodiscard]] inline std::unique_ptr<Node> read_tree(std::string_view text) {
    std::unique_ptr<Node> root = read_node(text);
    if (!text.empty()) {
        throw std::invalid_argument("Unexpected trailing characters in tree description");
    }
    return root;
}

}  // namespace w12
