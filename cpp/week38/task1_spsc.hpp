// Task 1: a ring buffer for one producer and one consumer. Now this is the ring
// of the textbook (baseline.hpp has a copy): each operation reads both indexes,
// the two indexes share a cache line, and every order is seq_cst.
#pragma once
#include <cstddef>
#include <optional>
#include <utility>
#include <vector>

#include "env.hpp"

namespace w38 {

// A queue for at most `capacity` values: 1, 2, 4, 8, ... One thread calls
// try_push, and one other thread calls try_pop. Neither of them ever waits.
template <class Env, class T>
class SpscRing {
    template <class U>
    using Atomic = typename Env::template atomic<U>;  // Atomic<int>: std::atomic<int>, or the one of the checker
    template <class U>
    using Var = typename Env::template var<U>;  // Var<int>: an int with read() and write(), which the checker watches

public:
    explicit SpscRing(std::size_t capacity) : mask_(capacity - 1), slots_(capacity) {
        Env::name(head_, "head");  // names for the traces of the checker
        Env::name(tail_, "tail");
        for (std::size_t i = 0; i < capacity; ++i) Env::name(slots_[i], "slots", i);
    }

    // The producer. Puts the value at the end, or returns false if the ring is full.
    bool try_push(T value) {
        const std::size_t tail = tail_.load();
        if (tail - head_.load() > mask_) return false;
        slots_[tail & mask_].write(std::move(value));
        tail_.store(tail + 1);
        return true;
    }

    // The consumer. Takes the value at the front, or returns nothing if the ring is empty.
    std::optional<T> try_pop() {
        const std::size_t head = head_.load();
        if (head == tail_.load()) return std::nullopt;
        std::optional<T> value = slots_[head & mask_].read();
        head_.store(head + 1);
        return value;
    }

private:
    std::size_t mask_;
    std::vector<Var<T>> slots_;
    Atomic<std::size_t> head_{0};  // how many values were taken so far
    Atomic<std::size_t> tail_{0};  // how many were put in
};

}  // namespace w38
