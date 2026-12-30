// Task 8: the buffer pool of week 27 over an IoQueue. Now it has one request in
// flight, and waits for each of them: it is correct, and slow. Change the inside
// of the class as you want, but keep its public functions.
#pragma once
#include <cerrno>
#include <cstddef>
#include <cstdint>
#include <span>
#include <unordered_set>

#include "file.hpp"
#include "frames.hpp"
#include "uring.hpp"

namespace w39 {

// A buffer pool for one thread. Page p is the bytes 4096 * p ... of the file.
//
// * fix_many(pages, data) pins all pages of the list, and data[i] is the address of
//   the bytes of page pages[i]. A page can be in the list more than once. Then each
//   place in the list is one pin. All reads for the missing pages start before the
//   pool waits for the first of them, as far as the queue has room.
// * If the missing pages need more frames than there are without a pin, fix_many
//   returns false and changes nothing. (The pages of the list that are in the pool
//   need their frames too.)
// * unfix(page, dirty) takes one pin away. `dirty` says that the page was changed.
// * A dirty page that loses its frame is written behind: its bytes go into one of 64
//   buffers, the write starts, and the frame gets the new page at once. fix_many does
//   not wait for this write, as long as a buffer is free.
// * But the file is older than the pool now. If somebody wants a page whose write is
//   still in flight, the pool gives the new bytes, and not the ones in the file. And
//   two writes of one page are never in flight at the same time: the device can do
//   them in any sequence.
// * checkpoint() writes all dirty pages, and returns when all writes are done, also
//   the ones behind. Then the file has the newest bytes of all pages.
// * If a read fails (also after the end of the file, with -EIO), fix_many throws
//   std::system_error, after all its reads are done. The call leaves no pins, and the
//   pages that failed are not in the pool.
// * If a write fails, the next checkpoint() throws, and each later call of fix_many
//   or checkpoint() throws too.
// * The destructor waits for all requests in flight, and does not write anything new.
//
// Each request is one whole page, and a read or a write of less than 4096 bytes is a
// failure (-EIO). The queue belongs to the pool alone.
class UringPool {
public:
    UringPool(IoQueue& queue, std::size_t frames) : queue_(queue), frames_(frames) {}
    UringPool(const UringPool&) = delete;
    UringPool& operator=(const UringPool&) = delete;

    bool fix_many(std::span<const PageId> pages, std::span<std::byte*> data) {
        if (error_ != 0) throw_error(error_, "UringPool: an earlier write failed");
        // Are there enough frames?
        std::unordered_set<PageId> here, missing;
        for (const PageId p : pages) (frames_.find(p) ? here : missing).insert(p);
        std::size_t room = frames_.unpinned();
        for (const PageId p : here) room -= frames_.pins(*frames_.find(p)) == 0;
        if (missing.size() > room) return false;

        // First pin the pages that are here. Then nobody takes their frames.
        for (std::size_t i = 0; i < pages.size(); ++i) {
            if (const auto f = frames_.find(pages[i])) {
                frames_.pin(*f);
                data[i] = frames_.bytes(*f);
            } else {
                data[i] = nullptr;
            }
        }
        for (std::size_t i = 0; i < pages.size(); ++i) {
            if (data[i] != nullptr) continue;
            if (const auto f = frames_.find(pages[i])) {  // the page is in the list twice
                frames_.pin(*f);
                data[i] = frames_.bytes(*f);
                continue;
            }
            const Frames::Replaced r = frames_.replace(pages[i]);
            data[i] = frames_.bytes(r.frame);
            std::int64_t result = 0;
            if (r.dirty) {
                if (!queue_.write(data[i], page_bytes, offset_of(r.old_page), 0)) {
                    result = -EBUSY;
                } else {
                    result = wait();
                }
                if (result < 0) error_ = result;
            }
            if (result == 0) {
                if (!queue_.read(data[i], page_bytes, offset_of(pages[i]), 0)) {
                    result = -EBUSY;
                } else {
                    result = wait();
                }
            }
            if (result < 0) {  // take all pins of this call away again
                frames_.drop(pages[i]);
                for (std::size_t j = 0; j < pages.size(); ++j)
                    if (pages[j] != pages[i] && data[j] != nullptr) frames_.unpin(pages[j], false);
                throw_error(result, "UringPool: a page");
            }
        }
        return true;
    }

    void unfix(PageId page, bool dirty) { frames_.unpin(page, dirty); }

    void checkpoint() {
        if (error_ != 0) throw_error(error_, "UringPool: an earlier write failed");
        for (FrameId f = 0; f < frames_.count(); ++f) {
            if (!frames_.is_dirty(f)) continue;
            if (!queue_.write(frames_.bytes(f), page_bytes, offset_of(frames_.page_of(f)), 0))
                throw_error(error_ = -EBUSY, "UringPool: queue full");
            if (const std::int64_t r = wait(); r < 0) throw_error(error_ = r, "UringPool: a write");
            frames_.mark_clean(f);
        }
    }

private:
    static std::uint64_t offset_of(PageId page) { return std::uint64_t{page} * page_bytes; }

    // Waits for the only request in flight. 0, or a negative error number.
    std::int64_t wait() {
        queue_.submit(1);
        const Completion c = queue_.take().value();
        return c.result == static_cast<std::int64_t>(page_bytes) ? 0 : c.result < 0 ? c.result : -EIO;
    }

    IoQueue& queue_;
    Frames frames_;
    std::int64_t error_ = 0;  // of a write
};

}  // namespace w39
