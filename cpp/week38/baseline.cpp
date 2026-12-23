// Week 38: what the benchmark compares your code with. This file is given.
#include "baseline.hpp"

namespace w38::baseline {

// ---------------------------------------------------------------- One list of tasks

CentralScheduler::CentralScheduler(unsigned threads) {
    for (unsigned i = 1; i < threads; ++i) threads_.emplace_back([this] { work_until([this] { return stop_; }); });
}
CentralScheduler::~CentralScheduler() {
    {
        std::scoped_lock lock(mutex_);
        stop_ = true;
    }
    wake_.notify_all();
}
void CentralScheduler::push(Task* task) {
    {
        std::scoped_lock lock(mutex_);
        tasks_.push_back(task);
    }
    wake_.notify_one();
}
void CentralScheduler::wait(const std::atomic<std::uint32_t>& open) {
    work_until([&] { return open.load(std::memory_order_acquire) == 0; });
}
template <class Done>
void CentralScheduler::work_until(Done done) {
    std::unique_lock lock(mutex_);
    for (;;) {
        wake_.wait(lock, [&] { return done() || !tasks_.empty(); });
        if (done()) return;
        Task* const task = tasks_.back();
        tasks_.pop_back();
        lock.unlock();
        const bool last = task->run();
        lock.lock();
        if (last) wake_.notify_all();
    }
}

// ---------------------------------------------------------------- A tree with latches

struct CoupledTree::Node {
    explicit Node(int l) : level(l) {}
    std::shared_mutex latch;
    const int level;
    int count = 0;
    std::array<Key, capacity> keys{};
    std::array<Value, capacity> values{};         // in a leaf
    std::array<Node*, capacity + 1> children{};  // in an inner node
    Node* next = nullptr;                        // in a leaf
    std::size_t lower(Key key) const { return static_cast<std::size_t>(std::lower_bound(keys.begin(), keys.begin() + count, key) - keys.begin()); }
};

CoupledTree::CoupledTree() : root_(new Node(0)) {}
CoupledTree::~CoupledTree() { free_all(root_); }
void CoupledTree::free_all(Node* n) {
    if (n->level > 0)
        for (std::size_t i = 0; i <= static_cast<std::size_t>(n->count); ++i) free_all(n->children[i]);
    delete n;
}

std::optional<Value> CoupledTree::find(Key key) {
    root_latch_.lock_shared();
    Node* n = root_;
    n->latch.lock_shared();
    root_latch_.unlock_shared();
    while (n->level > 0) {
        Node* const child = n->children[n->lower(key)];
        child->latch.lock_shared();
        n->latch.unlock_shared();
        n = child;
    }
    std::optional<Value> value;
    const std::size_t i = n->lower(key);
    if (i < static_cast<std::size_t>(n->count) && n->keys[i] == key) value = n->values[i];
    n->latch.unlock_shared();
    return value;
}

void CoupledTree::scan(Key lo, Key hi, std::vector<std::pair<Key, Value>>& out) {
    root_latch_.lock_shared();
    Node* n = root_;
    n->latch.lock_shared();
    root_latch_.unlock_shared();
    while (n->level > 0) {
        Node* const child = n->children[n->lower(lo)];
        child->latch.lock_shared();
        n->latch.unlock_shared();
        n = child;
    }
    for (std::size_t i = n->lower(lo);;) {
        for (; i < static_cast<std::size_t>(n->count) && n->keys[i] <= hi; ++i) out.emplace_back(n->keys[i], n->values[i]);
        Node* const next = i < static_cast<std::size_t>(n->count) ? nullptr : n->next;
        if (next != nullptr) next->latch.lock_shared();
        n->latch.unlock_shared();
        if (next == nullptr) return;
        n = next;
        i = 0;
    }
}

bool CoupledTree::insert(Key key, Value value) {
    std::unique_lock top(root_latch_);
    Node* n = root_;
    n->latch.lock();
    if (n->count == capacity) {  // the tree grows
        Node* const root = new Node(n->level + 1);
        root->children[0] = n;
        split(n, root);
        n->latch.unlock();   // so nobody ever latches a node while it holds one below it
        root->latch.lock();  // nobody else can find this node before `top` is free
        root_ = root;
        n = root;
    }
    top.unlock();
    while (n->level > 0) {
        Node* child = n->children[n->lower(key)];
        child->latch.lock();
        if (child->count == capacity) {
            split(child, n);
            Node* const right = n->children[n->lower(key)];  // the half where the key belongs
            if (right != child) {
                right->latch.lock();
                child->latch.unlock();
                child = right;
            }
        }
        n->latch.unlock();
        n = child;
    }
    const std::size_t i = n->lower(key), count = static_cast<std::size_t>(n->count);
    const bool added = i == count || n->keys[i] != key;
    if (added) {
        std::copy_backward(n->keys.begin() + static_cast<std::ptrdiff_t>(i), n->keys.begin() + n->count, n->keys.begin() + n->count + 1);
        std::copy_backward(n->values.begin() + static_cast<std::ptrdiff_t>(i), n->values.begin() + n->count, n->values.begin() + n->count + 1);
        n->keys[i] = key;
        ++n->count;
    }
    n->values[i] = value;
    n->latch.unlock();
    return added;
}

// Moves the larger half of a full node to a new node on its right. The node and its
// parent are latched (or nobody else can find the parent yet), and the parent has room.
void CoupledTree::split(Node* node, Node* parent) {
    Node* const right = new Node(node->level);
    constexpr std::ptrdiff_t half = capacity / 2;
    const Key separator = node->keys[half - 1];
    std::copy(node->keys.begin() + half, node->keys.end(), right->keys.begin());
    right->count = capacity - half;
    if (node->level == 0) {
        std::copy(node->values.begin() + half, node->values.end(), right->values.begin());
        right->next = node->next;
        node->next = right;
        node->count = half;
    } else {  // the separator goes up, and it does not stay
        std::copy(node->children.begin() + half, node->children.end(), right->children.begin());
        node->count = half - 1;
    }
    const auto i = static_cast<std::ptrdiff_t>(parent->lower(separator));
    std::copy_backward(parent->keys.begin() + i, parent->keys.begin() + parent->count, parent->keys.begin() + parent->count + 1);
    std::copy_backward(parent->children.begin() + i + 1, parent->children.begin() + parent->count + 1, parent->children.begin() + parent->count + 2);
    parent->keys[static_cast<std::size_t>(i)] = separator;
    parent->children[static_cast<std::size_t>(i) + 1] = right;
    ++parent->count;
}

}  // namespace w38::baseline
