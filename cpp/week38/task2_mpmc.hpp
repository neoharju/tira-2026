// Task 2: a bounded queue for many producers and many consumers. Now it is a
// ring behind one lock, so only one thread at a time can use it.
#pragma once
#include <cstddef>
#include <optional>
#include <utility>
#include <vector>

#include "env.hpp"
#include "structures.hpp"

namespace w38 {

// A queue for at most `capacity` values: 2, 4, 8, ... Any number of threads can
// call both functions at the same time. try_push returns false if the queue is
// full, and try_pop returns nothing if it is empty. No call waits for another
// thread: if that thread is in the middle of its operation on the cell that we
// need, "full" or "empty" is the answer too. The values of one producer leave the
// queue in the order in which it put them in.
template <class Env, class T>
class MpmcQueue {
    template <class U>
    using Atomic = typename Env::template atomic<U>;
    template <class U>
    using Var = typename Env::template var<U>;

public:
    explicit MpmcQueue(std::size_t capacity) : mask_(capacity - 1), slots_(capacity) {
        Env::name(head_, "head");
        Env::name(tail_, "tail");
        for (std::size_t i = 0; i < capacity; ++i) Env::name(slots_[i], "slots", i);
    }

    bool try_push(T value) {
        lock_.lock();
        const std::size_t tail = tail_.read();
        const bool room = tail - head_.read() <= mask_;
        if (room) {
            slots_[tail & mask_].write(std::move(value));
            tail_.write(tail + 1);
        }
        lock_.unlock();
        return room;
    }

    std::optional<T> try_pop() {
        std::optional<T> value;
        lock_.lock();
        const std::size_t head = head_.read();
        if (head != tail_.read()) {
            value = slots_[head & mask_].read();
            head_.write(head + 1);
        }
        lock_.unlock();
        return value;
    }

private:
    std::size_t mask_;
    std::vector<Var<T>> slots_;
    SpinLock<Env> lock_;
    Var<std::size_t> head_, tail_;  // only with the lock
};

}  // namespace w38
