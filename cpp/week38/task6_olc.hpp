// Task 6: the readers of the B+ tree in tree.hpp. Now they lock each node on
// their way, as a writer does. That is correct, and it is the opposite of what we
// want: every reader writes to the root.
#pragma once
#include <optional>
#include <utility>
#include <vector>

#include "tree.hpp"

namespace w38 {

// The contracts are in tree.hpp.
template <class Env, int Capacity>
std::optional<Value> OlcTree<Env, Capacity>::find(Key key) const {
    NodeT* node = nullptr;
    for (;;) {
        node = root_.load(std::memory_order_acquire);
        node->version.lock();
        if (node == root_.load(std::memory_order_relaxed)) break;
        node->version.unlock();
    }
    while (node->level > 0) {
        NodeT* child = inner(node)->children[at(node->lower(key))].load(std::memory_order_relaxed);
        child->version.lock();  // the child first, then let go of the parent
        node->version.unlock();
        node = child;
    }
    std::optional<Value> value;
    const int i = node->lower(key);
    if (i < node->count.load(std::memory_order_relaxed) && node->keys[at(i)].load(std::memory_order_relaxed) == key)
        value = leaf(node)->values[at(i)].load(std::memory_order_relaxed);
    node->version.unlock();
    return value;
}

template <class Env, int Capacity>
void OlcTree<Env, Capacity>::scan(Key lo, Key hi, std::vector<std::pair<Key, Value>>& out) const {
    NodeT* node = nullptr;
    for (;;) {
        node = root_.load(std::memory_order_acquire);
        node->version.lock();
        if (node == root_.load(std::memory_order_relaxed)) break;
        node->version.unlock();
    }
    while (node->level > 0) {
        NodeT* child = inner(node)->children[at(node->lower(lo))].load(std::memory_order_relaxed);
        child->version.lock();
        node->version.unlock();
        node = child;
    }
    for (LeafT* l = leaf(node);;) {
        const int count = l->count.load(std::memory_order_relaxed);
        bool end = false;
        for (int i = l->lower(lo); i < count && !end; ++i) {
            const Key k = l->keys[at(i)].load(std::memory_order_relaxed);
            end = k > hi;
            if (!end) out.emplace_back(k, l->values[at(i)].load(std::memory_order_relaxed));
        }
        LeafT* const next = end ? nullptr : l->next.load(std::memory_order_relaxed);
        if (next != nullptr) next->version.lock();
        l->version.unlock();
        if (next == nullptr) return;
        l = next;
    }
}

}  // namespace w38
