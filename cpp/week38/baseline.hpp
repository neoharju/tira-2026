// Week 38: what the benchmark compares your code with. This file is given.
#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <deque>
#include <limits>
#include <mutex>
#include <optional>
#include <shared_mutex>
#include <thread>
#include <utility>
#include <vector>

#include "env.hpp"
#include "history.hpp"
#include "structures.hpp"
#include "tasking.hpp"

namespace w38::baseline {

// Task 1. The ring of the textbook: each operation reads both indexes, the two
// indexes share a cache line, and every order is seq_cst.
template <class T>
class SpscRing {
public:
    explicit SpscRing(std::size_t capacity) : mask_(capacity - 1), slots_(capacity) {}
    bool try_push(T value) {
        const std::size_t tail = tail_.load();
        if (tail - head_.load() > mask_) return false;
        slots_[tail & mask_] = std::move(value);
        tail_.store(tail + 1);
        return true;
    }
    std::optional<T> try_pop() {
        const std::size_t head = head_.load();
        if (head == tail_.load()) return std::nullopt;
        std::optional<T> value = std::move(slots_[head & mask_]);
        head_.store(head + 1);
        return value;
    }

private:
    std::size_t mask_;
    std::vector<T> slots_;
    std::atomic<std::size_t> head_{0};
    std::atomic<std::size_t> tail_{0};
};

// Task 2. A ring behind a std::mutex.
template <class T>
class MutexQueue {
public:
    explicit MutexQueue(std::size_t capacity) : mask_(capacity - 1), slots_(capacity) {}
    bool try_push(T value) {
        std::scoped_lock lock(mutex_);
        if (tail_ - head_ > mask_) return false;
        slots_[tail_++ & mask_] = std::move(value);
        return true;
    }
    std::optional<T> try_pop() {
        std::scoped_lock lock(mutex_);
        if (head_ == tail_) return std::nullopt;
        return std::move(slots_[head_++ & mask_]);
    }

private:
    std::mutex mutex_;
    std::size_t mask_;
    std::vector<T> slots_;
    std::size_t head_ = 0, tail_ = 0;
};

// Task 3. A std::deque behind a std::mutex.
template <class T>
class MutexDeque {
public:
    void push(T value) {
        std::scoped_lock lock(mutex_);
        values_.push_back(value);
    }
    std::optional<T> pop() {
        std::scoped_lock lock(mutex_);
        if (values_.empty()) return std::nullopt;
        const T value = values_.back();
        values_.pop_back();
        return value;
    }
    std::optional<T> steal() {
        std::scoped_lock lock(mutex_);
        if (values_.empty()) return std::nullopt;
        const T value = values_.front();
        values_.pop_front();
        return value;
    }

private:
    std::mutex mutex_;
    std::deque<T> values_;
};

// Task 4. One list of tasks behind one mutex. It has the interface of Scheduler.
class CentralScheduler {
public:
    explicit CentralScheduler(unsigned threads);
    ~CentralScheduler();
    CentralScheduler(const CentralScheduler&) = delete;
    CentralScheduler& operator=(const CentralScheduler&) = delete;

    template <class F>
    void run(F&& f) {
        f();
    }
    void push(Task* task);
    void wait(const std::atomic<std::uint32_t>& open);

private:
    template <class Done>
    void work_until(Done done);

    std::mutex mutex_;
    std::condition_variable wake_;
    std::vector<Task*> tasks_;
    bool stop_ = false;
    std::vector<std::jthread> threads_;
};

// Task 5. The hash table behind one reader-writer lock. No reader is inside when a
// writer removes a node, so the node goes back at once.
class SharedTable {
public:
    explicit SharedTable(std::size_t buckets) : reclaim_(1), table_(reclaim_, buckets) {}
    std::optional<Value> find(unsigned, Key key) {
        std::shared_lock lock(mutex_);
        return table_.find(0, key);
    }
    bool put(unsigned, Key key, Value value) {
        std::scoped_lock lock(mutex_);
        return table_.put(0, key, value);
    }
    bool erase(unsigned, Key key) {
        std::scoped_lock lock(mutex_);
        return table_.erase(0, key);
    }

private:
    std::shared_mutex mutex_;
    DeleteNow<Real> reclaim_;
    Table<Real, DeleteNow<Real>> table_;
};

// Task 6. A B+ tree with a std::shared_mutex in each node, and latch coupling: a
// reader takes shared latches (chapter 32), and a writer takes exclusive ones. A
// writer splits each full node on its way down, so it holds at most two latches.
class CoupledTree {
public:
    CoupledTree();
    ~CoupledTree();
    CoupledTree(const CoupledTree&) = delete;
    CoupledTree& operator=(const CoupledTree&) = delete;

    std::optional<Value> find(Key key);
    void scan(Key lo, Key hi, std::vector<std::pair<Key, Value>>& out);
    bool insert(Key key, Value value);

private:
    static constexpr int capacity = 64;
    struct Node;
    static void split(Node* node, Node* parent);
    static void free_all(Node* n);

    std::shared_mutex root_latch_;  // protects root_: take it before the latch of the root
    Node* root_;
};

// Task 7. The search of Wing and Gong (1993), without a memo: it takes one
// operation that can be the next one, tries it, and goes on with the rest. If that
// does not work, it takes the operation back and tries another one.
template <class Spec>
class Search {
    using Event = w38::Event<typename Spec::Operation>;

public:
    Search(const Spec& spec, const History<typename Spec::Operation>& history) : spec_(spec) {
        for (const auto& thread : history) events_.insert(events_.end(), thread.begin(), thread.end());
        std::ranges::sort(events_, {}, &Event::call);
        taken_.assign(events_.size(), false);
    }
    bool run() { return rest(events_.size(), 0, typename Spec::State{}); }

private:
    // Is there an order for the `open` operations that are not taken? The first of
    // them is at `first` or later.
    bool rest(std::size_t open, std::size_t first, const typename Spec::State& state) {
        if (open == 0) return true;
        while (taken_[first]) ++first;
        std::uint64_t first_done = std::numeric_limits<std::uint64_t>::max();
        for (std::size_t i = first; i < events_.size() && events_[i].call < first_done; ++i)
            if (!taken_[i]) first_done = std::min(first_done, events_[i].done);
        for (std::size_t i = first; i < events_.size() && events_[i].call < first_done; ++i) {
            if (taken_[i]) continue;
            typename Spec::State after = state;
            if (!spec_.step(after, events_[i].what)) continue;
            taken_[i] = true;
            if (rest(open - 1, first, after)) return true;
            taken_[i] = false;
        }
        return false;
    }

    const Spec& spec_;
    std::vector<Event> events_;  // of all threads, in the order of their calls
    std::vector<bool> taken_;
};
template <class Spec>
bool search(const Spec& spec, const History<typename Spec::Operation>& history) {
    return Search<Spec>(spec, history).run();
}

}  // namespace w38::baseline
