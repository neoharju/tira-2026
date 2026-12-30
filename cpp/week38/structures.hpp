// Week 38: given structures that the tasks and the tests use. All of them are
// templates over an environment (env.hpp).
//
//   SpinLock    a lock from one atomic
//   Parking     where idle threads sleep (task 4)
//   Stack       a lock-free stack whose nodes need a reclaimer (task 5)
//   Table       a hash table whose readers take no lock (task 5)
//   DeleteNow   the reclaimer that is wrong
#pragma once
#include <bit>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>

#include "env.hpp"

namespace w38 {

using Key = std::uint64_t;
using Value = std::uint64_t;

// ---------------------------------------------------------------- A lock

template <class Env>
class SpinLock {
public:
    SpinLock() { Env::name(locked_, "lock"); }
    void lock() {
        while (locked_.exchange(true, std::memory_order_acquire))
            while (locked_.load(std::memory_order_relaxed)) Env::pause();  // look without writing, until it seems to be free
    }
    void unlock() { locked_.store(false, std::memory_order_release); }

private:
    typename Env::template atomic<bool> locked_{false};
};

// ---------------------------------------------------------------- Where idle threads sleep
//
// The thread that finds no work:              The thread that made some work:
//
//   const auto ticket = parking.prepare();      deque.push(task);
//   if (there is work now) parking.cancel();    parking.wake_one();
//   else parking.sleep(ticket);
//
// Between "there is no work" and "good night", somebody can bring work. So an
// idle thread first says that it goes to bed, then it looks one last time.
template <class Env>
class Parking {
public:
    Parking() {
        Env::name(sleepers_, "sleepers");
        Env::name(signal_, "signal");
    }
    [[nodiscard]] std::uint32_t prepare() {
        sleepers_.fetch_add(1, std::memory_order_relaxed);
        Env::fence(std::memory_order_seq_cst);  // first our name on the list, then the last look
        return signal_.load(std::memory_order_acquire);
    }
    void cancel() { sleepers_.fetch_sub(1, std::memory_order_relaxed); }
    // Sleeps until somebody calls wake_one or wake_all after our prepare().
    void sleep(std::uint32_t ticket) {
        signal_.wait(ticket, std::memory_order_acquire);
        sleepers_.fetch_sub(1, std::memory_order_relaxed);
    }

    void wake_one() {
        if (nobody_sleeps()) return;
        signal_.fetch_add(1, std::memory_order_release);
        signal_.notify_one();
    }
    void wake_all() {
        if (nobody_sleeps()) return;
        signal_.fetch_add(1, std::memory_order_release);
        signal_.notify_all();
    }

private:
    bool nobody_sleeps() {
        Env::fence(std::memory_order_seq_cst);  // first the work, then a look at the list
        return sleepers_.load(std::memory_order_relaxed) == 0;
    }
    alignas(cache_line) typename Env::template atomic<std::uint32_t> sleepers_{0};
    alignas(cache_line) typename Env::template atomic<std::uint32_t> signal_{0};
};

// ---------------------------------------------------------------- Reclaimers
//
// A reclaimer decides when the memory of a removed node goes back. It has the
// interface of Epochs (task 5):
//
//   auto guard = reclaim.enter(slot);   // this thread starts to look at nodes
//   Node* n = guard.protect(head);      // reads the atomic pointer. While the guard lives, *n is not freed.
//   reclaim.retire(slot, node);         // the node is out of the structure: free it when nobody can hold it any more
//
// Each thread has its own slot: a number 0 ... slots - 1.

// The obvious one, and it is wrong: it frees the node at once.
template <class Env>
class DeleteNow {
public:
    explicit DeleteNow(unsigned, std::size_t = 0) {}
    struct [[nodiscard]] Guard {
        ~Guard() {}
        template <class T>
        [[nodiscard]] T* protect(const typename Env::template atomic<T*>& source) const {
            return source.load(std::memory_order_acquire);
        }
    };
    [[nodiscard]] Guard enter(unsigned) { return {}; }
    template <class T>
    void retire(unsigned, T* p) {
        Env::destroy(p);
    }
};

// ---------------------------------------------------------------- A lock-free stack (Treiber, 1986)

template <class Env, class T, class Reclaim>
class Stack {
    template <class U>
    using Atomic = typename Env::template atomic<U>;
    template <class U>
    using Var = typename Env::template var<U>;

    struct Node {
        explicit Node(T v) : value(std::move(v)) {
            Env::name(value, "value");
            Env::name(next, "next");
        }
        Var<T> value;
        Var<Node*> next;
    };

public:
    explicit Stack(Reclaim& reclaim) : reclaim_(reclaim) { Env::name(head_, "head"); }
    ~Stack() {  // no other thread uses the stack any more
        for (Node* n = head_.load(std::memory_order_relaxed); n != nullptr;) {
            Node* next = n->next.read();
            Env::destroy(n);
            n = next;
        }
    }
    Stack(const Stack&) = delete;
    Stack& operator=(const Stack&) = delete;

    void push(T value) {
        Node* n = Env::template make<Node>(std::move(value));
        Node* head = head_.load(std::memory_order_relaxed);
        do n->next.write(head);
        while (!head_.compare_exchange_weak(head, n, std::memory_order_release, std::memory_order_relaxed));
    }

    // Takes the last value.
    std::optional<T> pop(unsigned slot) {
        Node* n = nullptr;
        std::optional<T> value;
        {
            const auto guard = reclaim_.enter(slot);
            for (;;) {
                n = guard.protect(head_);
                if (n == nullptr) return std::nullopt;
                Node* expected = n;
                if (head_.compare_exchange_weak(expected, n->next.read(), std::memory_order_relaxed)) break;
            }
            value = n->value.read();
        }
        reclaim_.retire(slot, n);
        return value;
    }

    // The last value. It stays in the stack.
    [[nodiscard]] std::optional<T> top(unsigned slot) {
        const auto guard = reclaim_.enter(slot);
        Node* n = guard.protect(head_);
        if (n == nullptr) return std::nullopt;
        return n->value.read();
    }

private:
    Reclaim& reclaim_;
    Atomic<Node*> head_{nullptr};
};

// ---------------------------------------------------------------- A hash table for many readers

// A fixed number of buckets, each with a linked list. A reader takes no lock.
// A writer locks one bucket, and it never changes the key or the value of a node
// that readers can see: it puts a new node into the place of the old one. A
// reader walks along a list, so its guard must protect all nodes that it can
// reach, as Epochs does.
template <class Env, class Reclaim>
class Table {
    template <class U>
    using Atomic = typename Env::template atomic<U>;
    template <class U>
    using Var = typename Env::template var<U>;

    struct Node {
        Node(Key k, Value v, Node* n) : key(k), value(v), next(n) {
            Env::name(key, "key");
            Env::name(value, "value");
            Env::name(next, "next");
        }
        Var<Key> key;      // written before readers can see the node, and never again
        Var<Value> value;
        Atomic<Node*> next;
    };
    struct alignas(cache_line) Bucket {
        Atomic<Node*> head{nullptr};
        SpinLock<Env> lock;
    };

public:
    // `buckets` is a power of two.
    Table(Reclaim& reclaim, std::size_t buckets) : reclaim_(reclaim), mask_(buckets - 1), buckets_(buckets) {
        for (std::size_t i = 0; i < buckets; ++i) Env::name(buckets_[i].head, "bucket", i);
    }
    ~Table() {
        for (Bucket& b : buckets_) {
            for (Node* n = b.head.load(std::memory_order_relaxed); n != nullptr;) {
                Node* next = n->next.load(std::memory_order_relaxed);
                Env::destroy(n);
                n = next;
            }
        }
    }
    Table(const Table&) = delete;
    Table& operator=(const Table&) = delete;

    [[nodiscard]] std::optional<Value> find(unsigned slot, Key key) {
        const auto guard = reclaim_.enter(slot);
        for (Node* n = guard.protect(bucket(key).head); n != nullptr; n = guard.protect(n->next))
            if (n->key.read() == key) return n->value.read();
        return std::nullopt;
    }

    // Adds the key and returns true, or replaces its value and returns false.
    bool put(unsigned slot, Key key, Value value) {
        Bucket& b = bucket(key);
        b.lock.lock();
        Atomic<Node*>* link = find_link(b, key);
        Node* old = link->load(std::memory_order_relaxed);
        Node* after = old == nullptr ? nullptr : old->next.load(std::memory_order_relaxed);
        link->store(Env::template make<Node>(key, value, after), std::memory_order_release);  // now readers can see it
        b.lock.unlock();
        if (old != nullptr) reclaim_.retire(slot, old);
        return old == nullptr;
    }

    // Removes the key. False: it was not there.
    bool erase(unsigned slot, Key key) {
        Bucket& b = bucket(key);
        b.lock.lock();
        Atomic<Node*>* link = find_link(b, key);
        Node* old = link->load(std::memory_order_relaxed);
        if (old != nullptr) link->store(old->next.load(std::memory_order_relaxed), std::memory_order_release);
        b.lock.unlock();
        if (old != nullptr) reclaim_.retire(slot, old);
        return old != nullptr;
    }

private:
    Bucket& bucket(Key key) { return buckets_[(key * 0x9E3779B97F4A7C15ULL >> 32) & mask_]; }
    // The pointer that points to the node of the key, or the last pointer of the list. Only with the lock.
    static Atomic<Node*>* find_link(Bucket& b, Key key) {
        Atomic<Node*>* link = &b.head;
        for (Node* n = link->load(std::memory_order_relaxed); n != nullptr && n->key.read() != key; n = link->load(std::memory_order_relaxed)) link = &n->next;
        return link;
    }

    Reclaim& reclaim_;
    std::size_t mask_;
    std::vector<Bucket> buckets_;
};

}  // namespace w38
