// Week 38, bonus: hazard pointers (Michael, 2004). The interface is that of
// Epochs, but a guard protects one node and not all of them: the node that its
// protect() returned last. So a sleeping reader holds back one node.
#pragma once
#include <algorithm>
#include <cstddef>
#include <vector>

#include "env.hpp"

namespace w38 {

template <class Env>
class HazardPointers {
    template <class U>
    using Atomic = typename Env::template atomic<U>;

    struct Removed {
        void* node;
        void (*destroy)(void*);
    };
    struct alignas(cache_line) Slot {
        Atomic<void*> hazard{nullptr};  // "I use this node, do not free it." Only the thread of this slot writes it.
        std::vector<Removed> waiting;   // only the thread of this slot uses it
    };

public:
    class [[nodiscard]] Guard {
    public:
        ~Guard() { hazard_.store(nullptr, std::memory_order_release); }  // who reads this knows that we are done with the node
        Guard(const Guard&) = delete;
        Guard& operator=(const Guard&) = delete;

        // Reads the pointer. Its node is safe until the next protect(), or until the guard ends.
        template <class T>
        T* protect(const Atomic<T*>& source) const {
            T* p = source.load(std::memory_order_relaxed);
            for (;;) {
                hazard_.store(p, std::memory_order_release);
                if (p == nullptr) return nullptr;  // nothing to protect, so no fence or reload needed
                Env::fence(std::memory_order_seq_cst);  // first the warning, then a second look
                T* const now = source.load(std::memory_order_acquire);  // synchronize with the publisher's release store before reading *now
                if (now == p) return p;  // the node was still in the structure when everybody could see our warning
                p = now;
            }
        }

    private:
        friend class HazardPointers;
        explicit Guard(Atomic<void*>& hazard) : hazard_(hazard) {}
        Atomic<void*>& hazard_;
    };

    // A thread looks at all hazards after each `batch` calls of retire. With a
    // batch of 2 * slots or more, at least half of the nodes go back each time.
    explicit HazardPointers(unsigned slots, std::size_t batch = 64) : slots_(slots), batch_(batch) {
        for (unsigned i = 0; i < slots; ++i) Env::name(slots_[i].hazard, "hazard", i);
    }
    ~HazardPointers() {
        for (Slot& s : slots_)
            for (const Removed& r : s.waiting) r.destroy(r.node);
    }
    HazardPointers(const HazardPointers&) = delete;
    HazardPointers& operator=(const HazardPointers&) = delete;

    Guard enter(unsigned slot) { return Guard(slots_[slot].hazard); }

    template <class T>
    void retire(unsigned slot, T* node) {
        Slot& s = slots_[slot];
        s.waiting.push_back({node, [](void* p) { Env::destroy(static_cast<T*>(p)); }});
        if (s.waiting.size() >= batch_) scan(s);
    }

    std::size_t waiting(unsigned slot) const { return slots_[slot].waiting.size(); }

private:
    void scan(Slot& mine) {
        Env::fence(std::memory_order_seq_cst);  // first our nodes are out, then we look at the hazards
        std::vector<void*> in_use;
        for (const Slot& s : slots_)
            if (void* p = s.hazard.load(std::memory_order_acquire)) in_use.push_back(p);
        std::ranges::sort(in_use);
        std::erase_if(mine.waiting, [&](const Removed& r) {
            if (std::ranges::binary_search(in_use, r.node)) return false;
            r.destroy(r.node);
            return true;
        });
    }

    std::vector<Slot> slots_;
    std::size_t batch_;
};

}  // namespace w38
