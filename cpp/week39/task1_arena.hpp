// Task 1: a bump arena. Now this asks `upstream` for every block and keeps a
// list of them: it is correct, and as slow as new and delete. Change the inside
// of the class as you want, but keep its public functions.
#pragma once
#include <cstddef>
#include <memory_resource>
#include <vector>

namespace w39 {

// Memory for many objects that all die at the same time.
//
// * allocate gives the next free bytes of the current block. If the block is
//   too small, the arena takes a new one from `upstream`. Each block is larger
//   than the one before, so n bytes need only O(log n) calls of upstream.
// * deallocate does nothing.
// * release makes all memory of the arena free at once. Everything that it gave
//   out is gone. The arena can be used again, and it keeps memory for that: if
//   the same requests come again and again, with a release between them, then
//   after some rounds the arena does not call upstream any more.
//   (std::pmr::monotonic_buffer_resource gives everything back in its release. So
//   it is not a solution.)
// * The destructor gives all blocks back to upstream, with the size and the
//   alignment with which they came.
//
// The arena holds at most 4 times the bytes that were asked for since the last
// release (with the padding for the alignment), plus 2 * first_block, plus what
// it kept from the rounds before. A request for more memory than there can be
// throws std::bad_alloc. One thread uses an arena.
class Arena final : public std::pmr::memory_resource {
public:
    explicit Arena(std::size_t first_block = 4096, std::pmr::memory_resource* upstream = std::pmr::new_delete_resource())
        : upstream_(upstream) {
        (void)first_block;
    }
    ~Arena() override { release(); }
    Arena(const Arena&) = delete;
    Arena& operator=(const Arena&) = delete;

    void release() noexcept {
        for (const Given& g : given_) upstream_->deallocate(g.address, g.bytes, g.alignment);
        given_.clear();
    }

private:
    void* do_allocate(std::size_t bytes, std::size_t alignment) override {
        given_.reserve(given_.size() + 1);  // so that push_back cannot throw after the allocation
        void* const p = upstream_->allocate(bytes, alignment);
        given_.push_back({p, bytes, alignment});
        return p;
    }
    void do_deallocate(void*, std::size_t, std::size_t) override {}
    bool do_is_equal(const std::pmr::memory_resource& other) const noexcept override { return this == &other; }

    struct Given {
        void* address;
        std::size_t bytes, alignment;
    };
    std::pmr::memory_resource* upstream_;
    std::vector<Given> given_;
};

}  // namespace w39
