// Week 39: the functions and the classes that you write. Each task is in its own
// file. The tests are in test.cpp and the speed goals in bench.cpp.
//
//   task 1: Arena                   (task1_arena.hpp)
//   task 2: SizeClassHeap           (task2_heap.hpp)
//   task 3: ThreadCachedHeap        (task3_thread_cache.hpp)
//   task 4: heap_usage and best_classes, below
//   task 5: read_direct, below
//   task 6: GroupCommitLog          (task6_log.hpp)
//   task 7: read_pages, below
//   task 8: UringPool               (task8_pool.hpp)
#pragma once
#include <cstddef>
#include <cstdint>
#include <mutex>
#include <span>
#include <string_view>
#include <vector>

#include "file.hpp"
#include "frames.hpp"
#include "os.hpp"
#include "record.hpp"
#include "size_classes.hpp"
#include "task1_arena.hpp"
#include "task2_heap.hpp"
#include "task3_thread_cache.hpp"
#include "task6_log.hpp"
#include "task8_pool.hpp"
#include "uring.hpp"

namespace w39 {

// ---------------------------------------------------------------- Fragmentation

// One event in the life of a heap. bytes > 0: the program allocates `bytes` bytes
// and calls them block number `block`. bytes == 0: it gives this block back.
struct Event {
    std::uint32_t block, bytes;
};

// Where the memory of a heap is, in bytes.
struct Usage {
    std::uint64_t live = 0;    // what the program asked for, in all blocks that are in use
    std::uint64_t blocks = 0;  // the size of these blocks. blocks - live is the internal waste.
    std::uint64_t spans = 0;   // what the heap has from the system. spans - blocks is the external waste.
    friend bool operator==(const Usage&, const Usage&) = default;
};

// Task 4. The usage of a heap after the last event of a trace. The heap works
// with these rules, so that everybody gets the same numbers:
//
// * A request gets a block of the smallest class that is large enough. `classes`
//   is sorted, its values are different, and the last one is large enough for
//   each request.
// * A span has 65536 bytes and belongs to one class: it has 65536 / class blocks.
//   No class is larger than 65536.
// * The spans have numbers: 0, 1, 2, ... A new block goes into the span with the
//   smallest number that belongs to its class and has a free block. If there is
//   none, the class gets a new span: the smallest number that is not in use.
// * A span without a block in use goes back to the system at once, and its number
//   is not in use any more.
//
// The trace is correct: a block number is given back before it is allocated again,
// and only blocks in use are given back. The numbers are smaller than trace.size().
[[nodiscard]] Usage heap_usage(std::span<const Event> trace, std::span<const std::uint32_t> classes);

// One bar of a histogram: `count` requests of exactly `bytes` bytes.
struct SizeCount {
    std::uint32_t bytes;
    std::uint64_t count;
};

// Task 4. The best size classes for these requests: at most k sizes, so that the
// internal waste, the sum of count * (class - bytes), is as small as possible. The
// result is sorted, and its last value is the largest size of the histogram. If
// more than one answer has the smallest waste, each of them is correct.
//
// The histogram is sorted by size, its sizes are different and its counts are
// positive. k >= 1. The sum of count * (largest size) is less than 2^62. An empty
// histogram has no classes.
[[nodiscard]] std::vector<std::uint32_t> best_classes(std::span<const SizeCount> histogram, std::size_t k);

// The internal waste of the requests with these classes (sorted, and the last one
// is large enough). Given.
[[nodiscard]] std::uint64_t internal_waste(std::span<const SizeCount> histogram, std::span<const std::uint32_t> classes);

// ---------------------------------------------------------------- Direct I/O

// Task 5. Reads out.size() bytes at `offset` of a file with direct I/O. Any offset,
// any size and any address of `out` are allowed, but each call of file.pread
// follows file.rules(). Returns the number of bytes: out.size(), or less if the file
// ends before. Throws std::system_error (throw_error) if a read fails, but not for
// -EINTR.
//
// * No read has more than 1 MB (1 << 20 bytes). If the file reads as much as it is
//   asked to, there are at most n / 1 MB + 3 calls for a range of n bytes.
// * The reads take no block before the first one or after the last one of the range.
// * The function uses at most 1 MB of memory for itself, and `out` gets only the
//   bytes of the range: the memory before and after it does not change.
[[nodiscard]] std::size_t read_direct(File& file, std::uint64_t offset, std::span<std::byte> out);

// ---------------------------------------------------------------- Pages with a queue

// Task 7. Reads the pages of the list: page pages[i] of the file goes to
// out[i * page_bytes], ... A page is page_bytes (4096) bytes at the offset
// pages[i] * page_bytes. out.size() == pages.size() * page_bytes, and out.data() is
// a multiple of page_bytes. No request is in flight at the start.
//
// * As long as pages wait, queue.capacity() requests are in flight, or almost.
// * A request can read less than it was asked for. Then the rest needs another one.
//   Its offset, its length and its address must be multiples of 512 again.
// * Requests with the result -EINTR or -EAGAIN start again.
// * If a request fails, or if a page is after the end of the file (result 0), the
//   function starts no other request. It waits for all requests in flight, because
//   they still write into `out`, and then it throws std::system_error (throw_error;
//   for the end of the file with -EIO).
void read_pages(IoQueue& queue, std::span<const PageId> pages, std::span<std::byte> out);

// ---------------------------------------------------------------- Baselines

// Simple versions for comparison (baseline.cpp).
namespace baseline {

// malloc and free for many threads, behind one lock.
class LockedHeap {
public:
    [[nodiscard]] void* allocate(std::size_t bytes);
    void deallocate(void* p) noexcept;

private:
    std::mutex lock_;
};

// The dynamic program with three loops: O(k n^2).
[[nodiscard]] std::vector<std::uint32_t> best_classes(std::span<const SizeCount> histogram, std::size_t k);

// One page of 4096 bytes after the other.
[[nodiscard]] std::size_t read_direct(File& file, std::uint64_t offset, std::span<std::byte> out);

// A log that writes and syncs each record alone.
class SyncLog {
public:
    explicit SyncLog(File& file) : file_(file) {}
    std::uint64_t append(std::string_view payload);

private:
    File& file_;
    std::mutex lock_;
    std::uint64_t end_ = 0;
};

// One read after the other.
void read_pages(File& file, std::span<const PageId> pages, std::span<std::byte> out);

// The buffer pool with one read or write after the other, as in week 27.
class SyncPool {
public:
    SyncPool(File& file, std::size_t frames) : file_(file), frames_(frames) {}
    [[nodiscard]] bool fix_many(std::span<const PageId> pages, std::span<std::byte*> data);
    void unfix(PageId page, bool dirty) { frames_.unpin(page, dirty); }
    void checkpoint();

private:
    File& file_;
    Frames frames_;
};

}  // namespace baseline

}  // namespace w39
