// The trees of week 7.
#pragma once
#include <string>
#include <vector>

namespace w07 {

// A node of a tree: its value, and its children from the left to the right.
struct Node {
    int value;
    std::vector<Node> children = {};

    // Two trees are equal if they have the same form and the same values.
    bool operator==(const Node& other) const = default;
};

// A person in a company, and the people who work directly for this person.
struct Employee {
    std::string name;
    std::vector<Employee> team = {};
};

}  // namespace w07
