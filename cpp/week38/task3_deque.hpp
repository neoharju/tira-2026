// Task 3: the deque of a thread that lets others steal. Now it is an array
// behind one lock, and the owner takes the lock for each of its own tasks.
#pragma once
#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <vector>

#include "env.hpp"
#include "structures.hpp"

namespace w38 {

// The owner, one thread, puts values in at the bottom and takes them out at the
// bottom: the last one first. Any other thread can take a value from the top:
// the oldest one first. No call waits for another thread. The deque has no limit:
// its array grows. A value is at most 8 bytes, for example a pointer.
template <class Env, class T>
class WorkDeque {
    template <class U>
    using Atomic = typename Env::template atomic<U>;

public:
    // `capacity` is the first size of the array: a power of two.
    explicit WorkDeque(std::size_t capacity = 256) : slots_(std::make_unique<Slots>(capacity)) {
        Env::name(top_, "top");
        Env::name(bottom_, "bottom");
    }

    // The owner.
    void push(T value) {
        lock_.lock();
        const std::int64_t top = top_.load(), bottom = bottom_.load();
        const auto size = static_cast<std::int64_t>(slots_->size());
        if (bottom - top == size) {
            auto larger = std::make_unique<Slots>(2 * slots_->size());
            for (std::int64_t i = top; i < bottom; ++i) at(*larger, i).store(at(*slots_, i).load());
            slots_ = std::move(larger);
        }
        at(*slots_, bottom).store(value);
        bottom_.store(bottom + 1);
        lock_.unlock();
    }

    // The owner. Nothing: the deque is empty.
    std::optional<T> pop() {
        std::optional<T> value;
        lock_.lock();
        const std::int64_t bottom = bottom_.load();
        if (top_.load() < bottom) {
            value = at(*slots_, bottom - 1).load();
            bottom_.store(bottom - 1);
        }
        lock_.unlock();
        return value;
    }

    // Any other thread. Nothing: the deque is empty, or another thread was faster.
    std::optional<T> steal() {
        std::optional<T> value;
        lock_.lock();
        const std::int64_t top = top_.load();
        if (top < bottom_.load()) {
            value = at(*slots_, top).load();
            top_.store(top + 1);
        }
        lock_.unlock();
        return value;
    }

    // Any thread. True: there was nothing in the deque at some moment during this call.
    bool empty() const { return top_.load() >= bottom_.load(); }

private:
    using Slots = std::vector<Atomic<T>>;
    static Atomic<T>& at(Slots& slots, std::int64_t i) { return slots[static_cast<std::size_t>(i) & (slots.size() - 1)]; }

    SpinLock<Env> lock_;
    std::unique_ptr<Slots> slots_;
    Atomic<std::int64_t> top_{0};     // the values are at top, top + 1, ..., bottom - 1
    Atomic<std::int64_t> bottom_{0};
};

}  // namespace w38
