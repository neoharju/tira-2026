// Week 38: a B+ tree whose readers write nothing (given, but for find and scan:
// task 6). It is the tree of week 32 with other locks: a node has no
// shared_mutex, it has a version.
//
// A writer makes the version odd, changes the node, and makes it even again. A
// reader takes no lock. It reads the version, reads the node, and reads the
// version again. If the number is the same and even, no writer was there, and
// everything that it read belongs together. If not, it throws the result away
// and starts again. This is optimistic lock coupling (Leis and others, 2016).
//
// A reader can read a node in the middle of a change. So every field that a
// writer changes is an atomic, and until the version is checked, a value that we
// read is only a guess: do not follow a pointer that comes from a guess.
#pragma once
#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <utility>
#include <vector>

#include "env.hpp"
#include "structures.hpp"

namespace w38 {

// The version of a node: a lock for writers, and a clock for readers.
template <class Env>
class Version {
public:
    Version() { Env::name(word_, "version"); }

    // A reader comes: the version in a moment when no writer is inside.
    std::uint64_t begin_read() const {
        for (;;) {
            const std::uint64_t v = word_.load(std::memory_order_acquire);
            if (v % 2 == 0) return v;
            Env::pause();
        }
    }
    // The reader asks: did no writer come since begin_read returned v?
    bool unchanged(std::uint64_t v) const {
        Env::fence(std::memory_order_acquire);  // first the reads of the node, then this one
        return word_.load(std::memory_order_relaxed) == v;
    }

    // A reader becomes the writer. False: somebody else wrote since begin_read returned v.
    // (Relaxed would do: begin_read has read the same number with acquire.)
    bool try_lock(std::uint64_t v) {
        if (!word_.compare_exchange_strong(v, v + 1, std::memory_order_acquire, std::memory_order_relaxed)) return false;
        Env::fence(std::memory_order_release);  // first the odd number, then the changes of the node
        return true;
    }
    void lock() {
        while (!try_lock(begin_read())) {}
    }
    void unlock() { word_.store(word_.load(std::memory_order_relaxed) + 1, std::memory_order_release); }
    // Releases a lock taken with try_lock(v) when the node was not changed, so readers do not retry.
    void unlock_unchanged(std::uint64_t v) { word_.store(v, std::memory_order_release); }

    std::uint64_t locks() const { return word_.load(std::memory_order_relaxed) / 2; }  // how often it was locked so far

private:
    typename Env::template atomic<std::uint64_t> word_{0};
};

// A leaf (level 0) has `count` keys in increasing order and their values, and a
// link to the leaf on its right. An inner node (level > 0) has `count` keys and
// count + 1 children: every key under children[i] is <= keys[i], and every key
// under children[i + 1] is > keys[i]. Nodes never merge, and no node is freed
// while the tree lives. (With erase and merges, the tree would need Epochs.)
template <class Env, int Capacity>
struct Node {
    explicit Node(int l) : level(l) {
        Env::name(count, "count");
        for (std::size_t i = 0; i < keys.size(); ++i) Env::name(keys[i], "keys", i);
    }
    const int level;  // never changes
    Version<Env> version;
    typename Env::template atomic<int> count{0};
    std::array<typename Env::template atomic<Key>, Capacity> keys;

    // The number of keys < key. While a writer is inside, the answer can be wrong,
    // but it is always 0 ... Capacity.
    int lower(Key key) const {
        int first = 0, n = count.load(std::memory_order_relaxed);
        while (n > 0) {
            const int half = n / 2;
            const bool right = keys[at(first + half)].load(std::memory_order_relaxed) < key;
            first += right ? half + 1 : 0;
            n = right ? n - half - 1 : half;
        }
        return first;
    }
    static constexpr std::size_t at(int i) { return static_cast<std::size_t>(i); }
};

template <class Env, int Capacity>
struct Leaf : Node<Env, Capacity> {
    Leaf() : Node<Env, Capacity>(0) {
        Env::name(next, "next");
        for (std::size_t i = 0; i < values.size(); ++i) Env::name(values[i], "values", i);
    }
    std::array<typename Env::template atomic<Value>, Capacity> values;
    typename Env::template atomic<Leaf*> next{nullptr};
};

template <class Env, int Capacity>
struct Inner : Node<Env, Capacity> {
    explicit Inner(int level) : Node<Env, Capacity>(level) {
        for (std::size_t i = 0; i < children.size(); ++i) Env::name(children[i], "children", i);
    }
    std::array<typename Env::template atomic<Node<Env, Capacity>*>, Capacity + 1> children;
};

template <class Env, int Capacity = 64>
class OlcTree {
    static_assert(Capacity >= 3);
    using NodeT = Node<Env, Capacity>;
    using LeafT = Leaf<Env, Capacity>;
    using InnerT = Inner<Env, Capacity>;
    static constexpr std::size_t at(int i) { return static_cast<std::size_t>(i); }

public:
    OlcTree() : root_(Env::template make<LeafT>()) { Env::name(root_, "root"); }
    ~OlcTree() { free_all(root_.load(std::memory_order_relaxed)); }
    OlcTree(const OlcTree&) = delete;
    OlcTree& operator=(const OlcTree&) = delete;

    // Task 6 (task6_olc.hpp). The value of the key, or nothing. Any thread, at any
    // time. It sees every insert that happens before the call, and perhaps one that
    // another thread makes at the same time. It writes to no node: other threads can
    // read the same nodes in their own caches.
    std::optional<Value> find(Key key) const;

    // Task 6. Appends the pairs with lo <= key <= hi to `out`, in increasing order.
    // Each leaf is read in one moment, but two leaves can be read in different
    // moments: a key that is there during the whole scan is in the result, and a
    // key that comes meanwhile may be there or not. It writes to no node.
    void scan(Key lo, Key hi, std::vector<std::pair<Key, Value>>& out) const;

    // Given. Adds the key and returns true, or replaces its value and returns false.
    // Any thread, at any time.
    bool insert(Key key, Value value) {
        for (;;)
            if (const std::optional<bool> added = try_insert(key, value)) return *added;
    }

    // Given, for one thread only: the number of keys, and (below) a check of all
    // rules, with a std::logic_error if one is broken.
    std::size_t size() const {
        const NodeT* n = root_.load(std::memory_order_relaxed);
        while (n->level > 0) n = inner(n)->children[0].load(std::memory_order_relaxed);
        std::size_t total = 0;
        for (const LeafT* l = leaf(n); l != nullptr; l = l->next.load(std::memory_order_relaxed)) total += at(l->count.load(std::memory_order_relaxed));
        return total;
    }
    // Given, for one thread only: how often a node of the tree was locked so far.
    // Reading must not change this number.
    std::uint64_t locks() const { return locks(root_.load(std::memory_order_relaxed)); }
    void validate() const {
        const LeafT* first = nullptr;
        const LeafT* last = nullptr;
        check(root_.load(std::memory_order_relaxed), 0, ~Key{0}, first, last);
        if (last->next.load(std::memory_order_relaxed) != nullptr) throw std::logic_error("the last leaf has a link");
    }

private:
    static LeafT* leaf(NodeT* n) { return static_cast<LeafT*>(n); }
    static const LeafT* leaf(const NodeT* n) { return static_cast<const LeafT*>(n); }
    static InnerT* inner(NodeT* n) { return static_cast<InnerT*>(n); }
    static const InnerT* inner(const NodeT* n) { return static_cast<const InnerT*>(n); }

    // One try of an insert. Nothing: another thread was in the way, or a node was
    // split, so start again. It goes down like a reader, and it locks only the
    // nodes that it changes. A full node is split on the way down, while its
    // parent still has room. So a split never travels up.
    std::optional<bool> try_insert(Key key, Value value) {
        InnerT* parent = nullptr;
        std::uint64_t parent_version = 0;
        NodeT* node = root_.load(std::memory_order_acquire);
        std::uint64_t version = node->version.begin_read();
        if (node != root_.load(std::memory_order_relaxed)) return std::nullopt;  // it was split, and it is not the root any more
        for (;;) {
            if (node->count.load(std::memory_order_relaxed) == Capacity) {
                if (parent != nullptr) {
                    if (!node->version.unchanged(version)) return std::nullopt;
                    if (!parent->version.try_lock(parent_version)) return std::nullopt;
                    if (!node->version.try_lock(version)) {
                        parent->version.unlock_unchanged(parent_version);
                        return std::nullopt;
                    }
                    split(node, parent);
                    node->version.unlock();
                    parent->version.unlock();
                } else if (node->version.try_lock(version)) {
                    split(node, nullptr);
                    node->version.unlock();
                }
                return std::nullopt;
            }
            if (node->level == 0) break;
            NodeT* child = inner(node)->children[at(node->lower(key))].load(std::memory_order_relaxed);
            if (!node->version.unchanged(version)) return std::nullopt;  // the child is only a guess until here
            const std::uint64_t child_version = child->version.begin_read();
            if (!node->version.unchanged(version)) return std::nullopt;  // the child was split before we read its version
            parent = inner(node), parent_version = version;
            node = child, version = child_version;
        }
        if (!node->version.try_lock(version)) return std::nullopt;
        const bool added = put(leaf(node), key, value);
        node->version.unlock();
        return added;
    }

    // Into a leaf that is locked and not full.
    static bool put(LeafT* l, Key key, Value value) {
        const int n = l->count.load(std::memory_order_relaxed), i = l->lower(key);
        const bool added = i == n || l->keys[at(i)].load(std::memory_order_relaxed) != key;
        if (added) {
            for (int j = n; j > i; --j) copy_pair(l, j - 1, l, j);
            l->keys[at(i)].store(key, std::memory_order_relaxed);
            l->count.store(n + 1, std::memory_order_relaxed);
        }
        l->values[at(i)].store(value, std::memory_order_relaxed);
        return added;
    }

    // Moves the larger half of a full node to a new node on its right. The node and
    // its parent are locked. No parent: the node is the root, and the tree grows.
    void split(NodeT* node, InnerT* parent) {
        NodeT* right = nullptr;
        Key separator = 0;
        if (node->level == 0) {
            LeafT* const l = leaf(node);
            LeafT* const r = Env::template make<LeafT>();
            constexpr int keep = (Capacity + 1) / 2;
            for (int i = keep; i < Capacity; ++i) copy_pair(l, i, r, i - keep);
            r->count.store(Capacity - keep, std::memory_order_relaxed);
            r->next.store(l->next.load(std::memory_order_relaxed), std::memory_order_relaxed);
            separator = l->keys[keep - 1].load(std::memory_order_relaxed);
            l->next.store(r, std::memory_order_relaxed);  // relaxed: a reader checks our version before it follows a link
            l->count.store(keep, std::memory_order_relaxed);
            right = r;
        } else {
            InnerT* const n = inner(node);
            InnerT* const r = Env::template make<InnerT>(node->level);
            constexpr int middle = Capacity / 2;  // its key goes up
            for (int i = middle + 1; i < Capacity; ++i) r->keys[at(i - middle - 1)].store(n->keys[at(i)].load(std::memory_order_relaxed), std::memory_order_relaxed);
            for (int i = middle + 1; i <= Capacity; ++i) copy_child(n, i, r, i - middle - 1);
            r->count.store(Capacity - middle - 1, std::memory_order_relaxed);
            separator = n->keys[middle].load(std::memory_order_relaxed);
            n->count.store(middle, std::memory_order_relaxed);
            right = r;
        }
        if (parent != nullptr) {
            const int n = parent->count.load(std::memory_order_relaxed), i = parent->lower(separator);
            for (int j = n; j > i; --j) {
                parent->keys[at(j)].store(parent->keys[at(j - 1)].load(std::memory_order_relaxed), std::memory_order_relaxed);
                copy_child(parent, j, parent, j + 1);
            }
            parent->keys[at(i)].store(separator, std::memory_order_relaxed);
            parent->children[at(i + 1)].store(right, std::memory_order_relaxed);
            parent->count.store(n + 1, std::memory_order_relaxed);
        } else {
            InnerT* const top = Env::template make<InnerT>(node->level + 1);
            top->keys[0].store(separator, std::memory_order_relaxed);
            top->children[0].store(node, std::memory_order_relaxed);
            top->children[1].store(right, std::memory_order_relaxed);
            top->count.store(1, std::memory_order_relaxed);
            root_.store(top, std::memory_order_release);  // release: a reader follows this one without a check
        }
    }
    static void copy_pair(const LeafT* from, int i, LeafT* to, int j) {
        to->keys[at(j)].store(from->keys[at(i)].load(std::memory_order_relaxed), std::memory_order_relaxed);
        to->values[at(j)].store(from->values[at(i)].load(std::memory_order_relaxed), std::memory_order_relaxed);
    }
    static void copy_child(const InnerT* from, int i, InnerT* to, int j) {
        to->children[at(j)].store(from->children[at(i)].load(std::memory_order_relaxed), std::memory_order_relaxed);
    }

    static void free_all(NodeT* n) {
        if (n->level == 0) return Env::destroy(leaf(n));
        for (int i = 0; i <= n->count.load(std::memory_order_relaxed); ++i) free_all(inner(n)->children[at(i)].load(std::memory_order_relaxed));
        Env::destroy(inner(n));
    }

    static std::uint64_t locks(const NodeT* n) {
        std::uint64_t sum = n->version.locks();
        if (n->level > 0)
            for (int i = 0; i <= n->count.load(std::memory_order_relaxed); ++i) sum += locks(inner(n)->children[at(i)].load(std::memory_order_relaxed));
        return sum;
    }

    // The keys under n must be in lo ... hi. The leaves come from left to right.
    void check(const NodeT* n, Key lo, Key hi, const LeafT*& first, const LeafT*& last) const {
        const int count = n->count.load(std::memory_order_relaxed);
        if (count < 0 || count > Capacity || (n->level > 0 && count == 0)) throw std::logic_error("a node with a wrong count");
        for (int i = 0; i < count; ++i) {
            const Key k = n->keys[at(i)].load(std::memory_order_relaxed);
            if (k < lo || k > hi) throw std::logic_error("a key is outside the range of its node");
            if (i > 0 && n->keys[at(i - 1)].load(std::memory_order_relaxed) >= k) throw std::logic_error("the keys of a node are not increasing");
        }
        if (n->level == 0) {
            if (last != nullptr && last->next.load(std::memory_order_relaxed) != leaf(n)) throw std::logic_error("the links are not the leaves in order");
            if (first == nullptr) first = leaf(n);
            last = leaf(n);
            return;
        }
        for (int i = 0; i <= count; ++i) {
            const NodeT* c = inner(n)->children[at(i)].load(std::memory_order_relaxed);
            if (c == nullptr || c->level != n->level - 1) throw std::logic_error("a child is missing or has a wrong level");
            check(c, i == 0 ? lo : n->keys[at(i - 1)].load(std::memory_order_relaxed) + 1, i == count ? hi : n->keys[at(i)].load(std::memory_order_relaxed), first, last);
        }
    }

    typename Env::template atomic<NodeT*> root_;
};

}  // namespace w38
