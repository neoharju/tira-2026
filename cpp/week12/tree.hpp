// The trees of week 12.
#pragma once
#include <cstdlib>
#include <memory>
#include <string>

namespace w12 {

// A node of a tree with at most two children. If there's no child, its pointer is nullptr.
struct Node {
    int value;
    std::unique_ptr<Node> left = nullptr;
    std::unique_ptr<Node> right = nullptr;
};

// The tree as a text, so that you can print it. For example, "5(3(2,),8)" has the root 5
// with the children 3 and 8, and 2 is the left child of 3.
inline std::string to_text(const Node* node) {
    if (node == nullptr) {
        return "";
    }
    std::string text = std::to_string(node->value);
    if (node->left != nullptr || node->right != nullptr) {
        text += "(" + to_text(node->left.get()) + "," + to_text(node->right.get()) + ")";
    }
    return text;
}

// Reads the subtree that begins at `position` and moves the position behind it.
inline std::unique_ptr<Node> read_node(const char*& position) {
    if (*position == '\0' || *position == ',' || *position == ')') {
        return nullptr;
    }
    char* end = nullptr;
    std::unique_ptr<Node> node = std::make_unique<Node>(static_cast<int>(std::strtol(position, &end, 10)));
    position = end;
    if (*position == '(') {
        position++;
        node->left = read_node(position);
        position++;
        node->right = read_node(position);
        position++;
    }
    return node;
}

// The opposite of to_text.
inline std::unique_ptr<Node> read_tree(const std::string& text) {
    const char* position = text.c_str();
    return read_node(position);
}

}  // namespace w12
