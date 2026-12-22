// Week 38: structures with a bug (given, for task 8). Each structure here is
// correct with Bug::none, and wrong with every other value of its Bug. They are
// other structures than those of tasks 1 to 5, but they have the same interfaces.
#pragma once
#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>

#include "env.hpp"

namespace w38::mutants {

inline constexpr auto relaxed = std::memory_order_relaxed;
inline constexpr auto acquire = std::memory_order_acquire;
inline constexpr auto release = std::memory_order_release;
inline constexpr auto seq_cst = std::memory_order_seq_cst;

// ---------------------------------------------------------------- One producer, one consumer
//
// A ring with a flag in each slot. The two threads share no index at all
// (FastForward: Giacomoni, Moseley and Vachharajani, 2008).

enum class RingBug : std::uint8_t {
    none,
    flag_too_early,   // the producer sets the flag before it writes the value
    weak_flag,        // ... or sets it with a relaxed store
    free_too_early,   // the consumer clears the flag before it reads the value
    weak_free,        // ... or clears it with a relaxed store
    no_look           // the producer does not look if the slot is free
};
template <class Env, class T, RingBug bug = RingBug::none>
class FlagRing {
    struct Slot {
        typename Env::template atomic<bool> full{false};
        typename Env::template var<T> value;
    };

public:
    explicit FlagRing(std::size_t capacity) : slots_(capacity) {
        for (std::size_t i = 0; i < capacity; ++i) Env::name(slots_[i].full, "full", i), Env::name(slots_[i].value, "value", i);
    }
    bool try_push(T value) {
        Slot& s = slots_[tail_ % slots_.size()];
        if (bug != RingBug::no_look && s.full.load(acquire)) return false;
        if (bug == RingBug::flag_too_early) s.full.store(true, release);
        s.value.write(value);
        if (bug != RingBug::flag_too_early) s.full.store(true, bug == RingBug::weak_flag ? relaxed : release);
        ++tail_;
        return true;
    }
    std::optional<T> try_pop() {
        Slot& s = slots_[head_ % slots_.size()];
        if (!s.full.load(acquire)) return std::nullopt;
        if (bug == RingBug::free_too_early) s.full.store(false, release);
        std::optional<T> value = s.value.read();
        if (bug != RingBug::free_too_early) s.full.store(false, bug == RingBug::weak_free ? relaxed : release);
        ++head_;
        return value;
    }

private:
    std::vector<Slot> slots_;
    std::size_t head_ = 0;  // only the consumer uses it
    std::size_t tail_ = 0;  // only the producer uses it
};

// ---------------------------------------------------------------- Many producers, many consumers
//
// A ring behind one lock.

enum class QueueBug : std::uint8_t {
    none,
    two_steps,    // the lock is taken with a load and a store, and not in one step
    weak_lock,    // the lock is taken with a relaxed exchange
    weak_unlock,  // ... or released with a relaxed store
    early_look    // the producer looks if there is room before it has the lock
};
template <class Env, class T, QueueBug bug = QueueBug::none>
class LockQueue {
    template <class U>
    using Atomic = typename Env::template atomic<U>;

public:
    explicit LockQueue(std::size_t capacity) : slots_(capacity) {
        Env::name(locked_, "locked"), Env::name(head_, "head"), Env::name(tail_, "tail");
        for (std::size_t i = 0; i < capacity; ++i) Env::name(slots_[i], "slots", i);
    }
    bool try_push(T value) {
        bool room = has_room();
        lock();
        if (bug != QueueBug::early_look) room = has_room();
        if (room) {
            const std::size_t tail = tail_.load(relaxed);
            slots_[tail % slots_.size()].write(value);
            tail_.store(tail + 1, relaxed);
        }
        unlock();
        return room;
    }
    std::optional<T> try_pop() {
        std::optional<T> value;
        lock();
        const std::size_t head = head_.load(relaxed);
        if (head != tail_.load(relaxed)) {
            value = slots_[head % slots_.size()].read();
            head_.store(head + 1, relaxed);
        }
        unlock();
        return value;
    }

private:
    bool has_room() const { return tail_.load(relaxed) - head_.load(relaxed) < slots_.size(); }
    void lock() {
        if (bug == QueueBug::two_steps) {
            while (locked_.load(acquire)) Env::pause();
            locked_.store(true, relaxed);
        } else {
            while (locked_.exchange(true, bug == QueueBug::weak_lock ? relaxed : acquire)) Env::pause();
        }
    }
    void unlock() { locked_.store(false, bug == QueueBug::weak_unlock ? relaxed : release); }

    std::vector<typename Env::template var<T>> slots_;
    Atomic<bool> locked_{false};
    Atomic<std::size_t> head_{0}, tail_{0};  // they change only with the lock
};

// ---------------------------------------------------------------- One owner, many thieves
//
// The deque of Cilk-5 (Frigo, Leiserson and Randall, 1998). A thief takes a lock,
// and the owner takes it only if a thief could want the same value. Both first say
// what they want, and then they look at the other index. The array does not wrap
// around: there is room for `capacity` calls of push.

enum class DequeBug : std::uint8_t {
    none,
    no_fence,    // the owner looks at the other index too early: its own store is still in the store buffer
    weak_push,   // the owner publishes a new value with a relaxed store
    weak_pop,    // the owner takes a value with a relaxed store: a thief that reads this index knows nothing about the values
    lost_check,  // the owner does not look if a thief took the last value
    no_lock      // the thieves do not take the lock
};
template <class Env, class T, DequeBug bug = DequeBug::none>
class CilkDeque {
    template <class U>
    using Atomic = typename Env::template atomic<U>;

public:
    explicit CilkDeque(std::size_t capacity) : slots_(capacity) {
        Env::name(locked_, "locked"), Env::name(head_, "head"), Env::name(tail_, "tail");
        for (std::size_t i = 0; i < capacity; ++i) Env::name(slots_[i], "slots", i);
    }
    void push(T value) {
        const std::int64_t tail = tail_.load(relaxed);
        slot(tail).write(value);
        tail_.store(tail + 1, bug == DequeBug::weak_push ? relaxed : release);
    }
    std::optional<T> pop() {
        const std::int64_t tail = tail_.load(relaxed) - 1;
        if (!claim(tail)) {  // a thief wants it too: with the lock, there is only one of us
            tail_.store(tail + 1, release);
            lock();
            const bool mine = claim(tail);
            if (!mine) tail_.store(tail + 1, release);
            unlock();
            if (!mine) return std::nullopt;
        }
        return slot(tail).read();
    }
    std::optional<T> steal() {
        std::optional<T> value;
        lock();
        const std::int64_t head = head_.load(relaxed);
        head_.store(head + 1, relaxed);
        Env::fence(seq_cst);  // first say it, then look
        if (head + 1 <= tail_.load(acquire)) value = slot(head).read();
        else head_.store(head, relaxed);
        unlock();
        return value;
    }

private:
    // The owner says that it takes the value at `tail`. False: a thief says so too.
    bool claim(std::int64_t tail) {
        tail_.store(tail, bug == DequeBug::weak_pop ? relaxed : release);
        if (bug != DequeBug::no_fence) Env::fence(seq_cst);  // first say it, then look
        return bug == DequeBug::lost_check ? tail >= 0 : head_.load(relaxed) <= tail;
    }
    void lock() {
        while (bug != DequeBug::no_lock && locked_.exchange(true, acquire)) Env::pause();
    }
    void unlock() {
        if (bug != DequeBug::no_lock) locked_.store(false, release);
    }
    typename Env::template var<T>& slot(std::int64_t i) { return slots_[static_cast<std::size_t>(i)]; }

    std::vector<typename Env::template var<T>> slots_;
    Atomic<bool> locked_{false};
    Atomic<std::int64_t> head_{0};  // the thieves take here
    Atomic<std::int64_t> tail_{0};  // the owner puts and takes here
};

// ---------------------------------------------------------------- When may I free it?
//
// A reclaimer whose retire() waits until nobody can hold the node any more, as in
// userspace RCU (Desnoyers and others, 2012). There are two counters of readers, and
// the phase says which one a new reader uses. The writer changes the phase and waits
// until the old counter is 0. It does this two times, because a reader can be slow:
// it can look at the phase, sleep for a long time, and only then add itself to the
// counter of an old phase. Call retire() without a guard.

enum class PhasesBug : std::uint8_t {
    none,
    one_change,     // the writer changes the phase only one time: it goes on too early
    no_fence_read,  // the reader looks at the structure too early: its name can still be in the store buffer
    no_fence_free,  // the writer looks at the counters too early
    weak_leave      // the reader leaves with a relaxed store
};
template <class Env, PhasesBug bug = PhasesBug::none>
class Phases {
    template <class U>
    using Atomic = typename Env::template atomic<U>;

public:
    explicit Phases(unsigned, std::size_t = 0) {
        Env::name(phase_, "phase"), Env::name(locked_, "locked");
        for (std::size_t i = 0; i < 2; ++i) Env::name(readers_[i], "readers", i);
    }
    class [[nodiscard]] Guard {
    public:
        explicit Guard(Atomic<int>& readers) : readers_(readers) {}
        ~Guard() { readers_.fetch_sub(1, bug == PhasesBug::weak_leave ? relaxed : release); }
        Guard(const Guard&) = delete;
        Guard& operator=(const Guard&) = delete;
        template <class T>
        T* protect(const Atomic<T*>& source) const {
            return source.load(acquire);
        }

    private:
        Atomic<int>& readers_;
    };
    Guard enter(unsigned) {
        Atomic<int>& readers = readers_[phase_.load(relaxed)];
        readers.fetch_add(1, relaxed);
        if (bug != PhasesBug::no_fence_read) Env::fence(seq_cst);
        return Guard(readers);
    }
    template <class T>
    void retire(unsigned, T* node) {
        while (locked_.exchange(true, acquire)) Env::pause();  // one writer at a time
        for (int change = 0; change < (bug == PhasesBug::one_change ? 1 : 2); ++change) {
            const std::size_t old = phase_.load(relaxed);
            phase_.store(1 - old, relaxed);
            if (bug != PhasesBug::no_fence_free) Env::fence(seq_cst);
            while (readers_[old].load(acquire) != 0) Env::pause();
        }
        locked_.store(false, release);
        Env::destroy(node);
    }

private:
    Atomic<std::size_t> phase_{0};
    std::array<Atomic<int>, 2> readers_;
    Atomic<bool> locked_{false};
};

// ---------------------------------------------------------------- Where an idle thread sleeps
//
// The interface of Parking, for one thread that sleeps.

enum class BellBug : std::uint8_t {
    none,
    no_fence_sleep,  // the idle thread takes its last look too early: its name can still be in the store buffer
    no_fence_wake,   // the other thread looks at the bell too early: its work can still be in the store buffer
    no_change        // the bell rings, but the number on which the thread sleeps stays the same
};
template <class Env, BellBug bug = BellBug::none>
class Bell {
public:
    Bell() { Env::name(asleep_, "asleep"); }
    std::uint32_t prepare() {
        asleep_.store(1, relaxed);
        if (bug != BellBug::no_fence_sleep) Env::fence(seq_cst);
        return 1;
    }
    void cancel() { asleep_.store(0, relaxed); }
    void sleep(std::uint32_t ticket) { asleep_.wait(ticket, acquire); }
    void wake_one() {
        if (bug != BellBug::no_fence_wake) Env::fence(seq_cst);
        if (asleep_.load(relaxed) == 0) return;
        if (bug != BellBug::no_change) asleep_.store(0, release);
        asleep_.notify_one();
    }

private:
    typename Env::template atomic<std::uint32_t> asleep_{0};
};

}  // namespace w38::mutants
