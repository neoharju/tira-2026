// Task 8: pages with latches. fetch_read and fetch_write pin the page under
// the shard's mutex, unlock the mutex, and only then lock the frame's latch
// (shared or exclusive). ReadGuard::release() unlocks the latch first and then
// unpins; WriteGuard::release() calls unpin(page, true) BEFORE unlocking its
// latch so a concurrent flush_all() (which also takes frame latch -> shard
// mutex) can never miss a completed write or race with it.
#include "sharded.hpp"

namespace w27 {

ReadGuard ShardedPool::fetch_read(PageId page) {
    (void)page;  // TODO
    return {};
}

WriteGuard ShardedPool::fetch_write(PageId page) {
    (void)page;  // TODO
    return {};
}

void ReadGuard::release() {
    // TODO: unlock and unpin
    pool = nullptr;
    bytes = nullptr;
    latch = nullptr;
}

void WriteGuard::release() {
    // TODO: unpin as dirty BEFORE unlocking the latch (frame latch -> shard mutex)
    pool = nullptr;
    bytes = nullptr;
    latch = nullptr;
}

}  // namespace w27
