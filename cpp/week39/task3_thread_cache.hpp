// Task 3: a heap for many threads. Now it is the heap of task 2 with one lock:
// it is correct, and the threads wait for each other all the time. Change the
// inside of the two classes as you want, but keep their public functions.
#pragma once
#include <cstddef>
#include <mutex>

#include "task2_heap.hpp"

namespace w39 {

// One heap for all threads of a program. Each thread makes its own Cache, and
// takes and gives its blocks there. A block can go back through the cache of
// another thread than the one that allocated it.
//
// * Most calls touch only the cache, without a lock and without an atomic
//   operation. A cache that is empty takes many blocks from the common heap at
//   once, and a cache that is too full gives many back.
// * A cache keeps at most 64 KB of free blocks for each size class.
// * The destructor of a cache gives all its free blocks to the common heap. The
//   blocks that are in use stay as they are. The next caches can use the memory.
// * So memory never collects in one place: if one thread allocates and another
//   one frees, for ever, then the heap stays small.
// * usable_size(p) is the size of the block at p. Each thread that has the block can
//   ask, and it does not need a cache.
// * After lock(), no other thread is inside the common heap, until unlock(). Only the
//   bonus needs this, for a program that calls fork.
// * All caches are gone, and all blocks are back, before the heap is destroyed.
class ThreadCachedHeap {
public:
    ThreadCachedHeap() = default;
    ThreadCachedHeap(const ThreadCachedHeap&) = delete;
    ThreadCachedHeap& operator=(const ThreadCachedHeap&) = delete;

    std::size_t usable_size(const void* p) const { return common_.usable_size(p); }
    void lock() { lock_.lock(); }
    void unlock() { lock_.unlock(); }

    // The part of one thread. Only this thread uses it.
    class Cache {
    public:
        explicit Cache(ThreadCachedHeap& heap) : heap_(heap) {}
        Cache(const Cache&) = delete;
        Cache& operator=(const Cache&) = delete;

        // The contract of SizeClassHeap::allocate and deallocate.
        void* allocate(std::size_t bytes) {
            const std::lock_guard lock(heap_.lock_);
            return heap_.common_.allocate(bytes);
        }
        void deallocate(void* p) noexcept {
            const std::lock_guard lock(heap_.lock_);
            heap_.common_.deallocate(p);
        }

    private:
        ThreadCachedHeap& heap_;
    };

private:
    std::mutex lock_;
    SizeClassHeap common_;  // the lock protects it
};

}  // namespace w39
