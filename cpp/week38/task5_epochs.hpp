// Task 5: epoch-based reclamation. Now one counter says how many threads are
// inside, and removed nodes go back only in a moment when it is 0. That is
// correct. But all readers write this counter, and in a busy program the moment
// may never come.
#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>

#include "env.hpp"

namespace w38 {

// Decides when the memory of removed nodes goes back. Each thread has its own
// slot (0 ... slots - 1), and only this thread uses the slot.
//
//   auto guard = epochs.enter(slot);   // while the guard lives, nothing that this thread can reach is freed
//   Node* n = guard.protect(pointer);  // reads an atomic pointer
//   epochs.retire(slot, node);         // the node is out of the structure: no thread that enters from now on
//                                      // can reach it. It goes back when nobody can hold it any more.
//
// A thread has at most one guard at a time. It may call retire while it has one.
// No function waits for another thread.
template <class Env>
class Epochs {
    template <class U>
    using Atomic = typename Env::template atomic<U>;

    struct Removed {
        void* node;
        void (*destroy)(void*);
    };
    struct alignas(cache_line) Slot {
        std::vector<Removed> waiting;  // only the thread of this slot uses it
    };

public:
    class [[nodiscard]] Guard {
    public:
        ~Guard() { epochs_.leave(slot_); }
        Guard(const Guard&) = delete;
        Guard& operator=(const Guard&) = delete;
        template <class T>
        T* protect(const Atomic<T*>& source) const {
            return source.load(std::memory_order_acquire);  // the guard protects every node, so there is nothing more to do
        }

    private:
        friend class Epochs;
        Guard(Epochs& epochs, unsigned slot) : epochs_(epochs), slot_(slot) {}
        Epochs& epochs_;
        unsigned slot_;
    };

    // A thread tries to give memory back after each `batch` calls of retire.
    explicit Epochs(unsigned slots, std::size_t batch = 64) : slots_(slots), batch_(batch) { Env::name(inside_, "inside"); }
    // No thread uses the object any more: everything that still waits goes back.
    ~Epochs() {
        for (Slot& s : slots_) free_all(s);
    }
    Epochs(const Epochs&) = delete;
    Epochs& operator=(const Epochs&) = delete;

    Guard enter(unsigned slot) {
        inside_.fetch_add(1);
        Env::fence(std::memory_order_seq_cst);  // first say that we are inside, then look at the structure
        return Guard(*this, slot);
    }

    template <class T>
    void retire(unsigned slot, T* node) {
        Slot& s = slots_[slot];
        s.waiting.push_back({node, [](void* p) { Env::destroy(static_cast<T*>(p)); }});
        Env::fence(std::memory_order_seq_cst);  // first the node is out, then look who is inside
        if (s.waiting.size() >= batch_ && inside_.load() == 0) free_all(s);
    }

    // How many removed nodes of this slot are not back yet. Only for its thread.
    std::size_t waiting(unsigned slot) const { return slots_[slot].waiting.size(); }

private:
    void leave(unsigned) { inside_.fetch_sub(1); }
    static void free_all(Slot& s) {
        for (const Removed& r : s.waiting) r.destroy(r.node);
        s.waiting.clear();
    }

    std::vector<Slot> slots_;
    std::size_t batch_;
    alignas(cache_line) Atomic<std::uint64_t> inside_{0};  // how many threads have a guard
};

}  // namespace w38
