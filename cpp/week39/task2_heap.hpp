// Task 2: a heap for one thread, with size classes. Now this is malloc of the C
// library. Change the inside of the class as you want, but keep its public
// functions: the tests, the benchmark and task 3 use them.
#pragma once
#include <malloc.h>

#include <cstddef>
#include <cstdlib>
#include <new>

#include "os.hpp"
#include "size_classes.hpp"

namespace w39 {

// Blocks of memory of any size, for one thread.
//
// * allocate(n) returns a block of at least n bytes, whose address is a multiple
//   of 16. allocate(0) returns a block too. A request of at most max_small bytes
//   gets a block of its size class (size_classes.hpp). A larger one gets its own
//   mapping, which is at most 2 pages larger than the request. If the system has
//   no memory, allocate throws std::bad_alloc.
// * deallocate(p) takes back a block of this heap. It gets only the address, as
//   free does. deallocate(nullptr) does nothing.
// * usable_size(p) is the size of the block at p. Another thread than the one that
//   uses the heap can ask too, if it has the block at p (task 3 needs this).
// * All memory comes from os::map, and nothing from malloc or new. When all
//   blocks are back, the heap holds at most 8 MB of the system. While it is in
//   use, it holds at most 8 MB more than 1.25 times the largest total size of the
//   blocks that were in use at the same time, if the sizes do not change much
//   over time (the section on fragmentation says why there is no better promise).
// * All blocks are back before the heap is destroyed.
class SizeClassHeap {
public:
    SizeClassHeap() = default;
    SizeClassHeap(const SizeClassHeap&) = delete;
    SizeClassHeap& operator=(const SizeClassHeap&) = delete;

    void* allocate(std::size_t bytes) {
        void* const p = std::malloc(bytes == 0 ? 1 : bytes);
        if (p == nullptr) throw std::bad_alloc();
        return p;
    }

    void deallocate(void* p) noexcept { std::free(p); }

    std::size_t usable_size(const void* p) const { return ::malloc_usable_size(const_cast<void*>(p)); }
};

}  // namespace w39
