// Task 7: the sharded buffer pool. Now it has one shard with all the frames,
// so every thread waits for the same mutex. Make `shards` shards, each with
// frames / shards frames, and lock only the shard of the page.
#include "sharded.hpp"

namespace w27 {

ShardedPool::ShardedPool(std::size_t frames, std::size_t count, Disk& d) : disk(d) {
    (void)count;  // TODO
    shards.push_back(std::make_unique<Shard>(frames, d));
}

std::byte* ShardedPool::fetch(PageId page) {
    Shard& s = *shards[shard_of(page)];
    std::scoped_lock lock(s.mutex);
    return s.pool.fetch(page);
}

std::pair<PageId, std::byte*> ShardedPool::create() {
    const PageId page = disk.allocate();
    Shard& s = *shards[shard_of(page)];
    std::scoped_lock lock(s.mutex);
    return {page, s.pool.create(page)};
}

bool ShardedPool::unpin(PageId page, bool dirty) {
    Shard& s = *shards[shard_of(page)];
    std::scoped_lock lock(s.mutex);
    return s.pool.unpin(page, dirty);
}

void ShardedPool::flush_all() {
    // Acquire each frame's latch shared BEFORE the shard mutex: never hold
    // s->mutex while waiting on a frame latch (matching fetch_read/fetch_write
    // and WriteGuard::release, preventing both AB-BA deadlocks and data races
    // against concurrent WriteGuard writers).
    for (auto& s : shards) {
        for (FrameId f = 0; f < s->pool.frame_count(); ++f) {
            std::shared_lock frame_lock(s->latches[f]);
            std::scoped_lock shard_lock(s->mutex);
            const PageId page = s->pool.page_of[f];
            if (page != no_page) s->pool.flush(page);
        }
    }
}

}  // namespace w27
