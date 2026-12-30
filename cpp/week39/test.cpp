// Tests for week 39. Run the tests of one task with: ./w39_test -tc="task3*"
// Tasks 3 and 6 use threads: run their tests in the tsan preset too.
//
// Most tests of tasks 5 to 8 work with a file or a queue that exists only in this
// program (SimFile and SimQueue, below). They are as difficult as a real one can
// be, and they need no disk. A few tests use a real file in the folder
// TIRA_SCRATCH, and io_uring. If the system does not allow io_uring, these tests
// say so, and the others still run.
#include <doctest/doctest.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cerrno>
#include <chrono>
#include <cstring>
#include <deque>
#include <functional>
#include <limits>
#include <map>
#include <memory>
#include <mutex>
#include <numeric>
#include <set>
#include <string>
#include <system_error>
#include <thread>
#include <vector>

#include "tasks.hpp"
#include "tira.hpp"
#include "workload.hpp"

#if defined(__SANITIZE_THREAD__)
#define W39_TSAN 1
#elif defined(__has_feature)
#if __has_feature(thread_sanitizer)
#define W39_TSAN 1
#endif
#endif

// The tests ask for more memory than there can be. Without this, the sanitizers
// stop the program at such a request to malloc.
extern "C" const char* __asan_default_options();
extern "C" const char* __asan_default_options() { return "allocator_may_return_null=1"; }
extern "C" const char* __tsan_default_options();
extern "C" const char* __tsan_default_options() { return "allocator_may_return_null=1"; }

using namespace w39;

namespace {

#if defined(__OPTIMIZE__) && !defined(W39_TSAN)
constexpr std::size_t effort = 10;
#else
constexpr std::size_t effort = 1;  // the debug build and the tsan build are slow
#endif

// The byte that a test writes at place i of block number `block`.
std::byte mark(std::uint64_t block, std::size_t i) { return static_cast<std::byte>(block * 31 + i * 7 + 1); }

// ---------------------------------------------------------------- Files and queues

// A file in memory. It checks the rules of direct I/O, it can read and write less
// than it is asked to, it can be interrupted, and it can fail. It knows which bytes
// are durable. Many threads can use it.
class SimFile final : public File {
public:
    explicit SimFile(std::uint64_t seed, DirectRules rules = {}) : rules_(rules), rng_(seed) {}

    std::int64_t pread(std::byte* to, std::size_t bytes, std::uint64_t offset) override {
        const std::lock_guard lock(lock_);
        ++reads;
        largest = std::max(largest, bytes);
        if (interrupts && rng_.below(4) == 0) return -EINTR;
        if (reinterpret_cast<std::uintptr_t>(to) % rules_.memory != 0 || offset % rules_.block != 0 || bytes % rules_.block != 0) {
            ++wrong_requests;
            return -EINVAL;
        }
        if (offset <= bad_offset && bad_offset < offset + bytes) return -EIO;
        first_read = std::min(first_read, offset);
        last_read = std::max(last_read, offset + bytes);
        if (short_transfers && bytes > rules_.block) bytes = rules_.block * (1 + rng_.below(bytes / rules_.block));
        const std::size_t n = offset >= data.size() ? 0 : std::min(bytes, data.size() - offset);
        if (n > 0) std::memcpy(to, data.data() + offset, n);
        return static_cast<std::int64_t>(n);
    }

    std::int64_t pwrite(const std::byte* from, std::size_t bytes, std::uint64_t offset) override {
        const std::lock_guard lock(lock_);
        ++writes;
        if (interrupts && rng_.below(4) == 0) return -EINTR;
        if (writes >= first_bad_write) return -ENOSPC;
        if (short_transfers && bytes > 1) bytes = 1 + rng_.below(bytes);
        if (offset + bytes > data.size()) data.resize(offset + bytes);
        std::memcpy(data.data() + offset, from, bytes);
        return static_cast<std::int64_t>(bytes);
    }

    std::int64_t fdatasync() override {
        if (before_sync) before_sync();  // without the lock: the other threads go on
        const std::lock_guard lock(lock_);
        if (interrupts && rng_.below(4) == 0) return -EINTR;
        // A failure is reported one time. After that the kernel says that all is well,
        // and the bytes are lost.
        if (++syncs == bad_sync) return -EIO;
        durable = data.size();
        return 0;
    }

    DirectRules rules() const override { return rules_; }

    std::size_t durable_bytes() {
        const std::lock_guard lock(lock_);
        return durable;
    }

    // The bytes as text, and the number of bytes that are durable.
    std::pair<std::string, std::size_t> image() {
        const std::lock_guard lock(lock_);
        return {std::string(reinterpret_cast<const char*>(data.data()), data.size()), durable};
    }

    std::vector<std::byte> data;
    std::size_t durable = 0;
    bool interrupts = false, short_transfers = false;
    std::uint64_t bad_offset = std::numeric_limits<std::uint64_t>::max();
    std::size_t first_bad_write = std::numeric_limits<std::size_t>::max(), bad_sync = 0;
    std::function<void()> before_sync;

    std::size_t reads = 0, writes = 0, syncs = 0, wrong_requests = 0, largest = 0;
    std::uint64_t first_read = std::numeric_limits<std::uint64_t>::max(), last_read = 0;

private:
    DirectRules rules_;
    Random rng_;
    std::mutex lock_;
};

// The two queues of io_uring, over an array in memory. The requests finish in a
// random sequence, and a request touches the memory of the program only when it
// finishes: so a program that looks too early, or that uses the memory again too
// early, sees or writes the wrong bytes.
class SimQueue final : public IoQueue {
public:
    SimQueue(std::vector<std::byte>& disk, std::size_t capacity, std::uint64_t seed) : disk_(disk), capacity_(capacity), rng_(seed) {}

    bool read(std::byte* to, std::size_t bytes, std::uint64_t offset, std::uint64_t id) override { return add({to, nullptr, bytes, offset, id}); }
    bool write(const std::byte* from, std::size_t bytes, std::uint64_t offset, std::uint64_t id) override {
        return add({nullptr, from, bytes, offset, id});
    }

    void submit(std::size_t wait_for = 0) override {
        if (wait_for > in_flight()) throw std::logic_error("SimQueue: submit waits for more results than there are requests");
        ++submits;
        most_in_flight = std::max(most_in_flight, in_flight());
        if (on_submit) on_submit(wait_for);
        for (const Request& r : new_) {
            if (r.from != nullptr)
                for (const Request& other : started_) two_writes = two_writes || (other.from != nullptr && other.offset == r.offset);
            started_.push_back(r);
        }
        new_.clear();
        while (results_.size() < wait_for) finish(pick());
        while (!started_.empty() && !lazy && rng_.below(4) == 0) finish(pick());
    }

    std::optional<Completion> take() override {
        if (results_.empty()) return std::nullopt;
        const Completion c = results_.front();
        results_.pop_front();
        error_seen_ = error_seen_ || (c.result <= 0 && c.result != -EINTR && c.result != -EAGAIN);
        return c;
    }

    std::size_t capacity() const override { return capacity_; }
    std::size_t in_flight() const override { return new_.size() + started_.size() + results_.size(); }
    std::size_t writes_in_flight() const {
        return static_cast<std::size_t>(std::ranges::count_if(started_, [](const Request& r) { return r.from != nullptr; }));
    }

    bool lazy = false;         // finishes only what the program waits for, and the writes last
    bool short_reads = false, interrupts = false;
    std::set<std::uint64_t> bad_reads, bad_writes;  // offsets
    std::function<void(std::size_t)> on_submit;
    std::size_t submits = 0, most_in_flight = 0, reads = 0, writes = 0;
    bool two_writes = false;  // two writes of the same place were in flight together
    std::size_t after_error = 0;  // requests that started after take() had returned an error

private:
    struct Request {
        std::byte* to;
        const std::byte* from;
        std::size_t bytes;
        std::uint64_t offset, id;
    };

    bool add(const Request& r) {
        if (in_flight() == capacity_) return false;
        if (error_seen_) ++after_error;
        new_.push_back(r);
        return true;
    }

    std::size_t pick() {
        if (lazy)
            for (std::size_t i = 0; i < started_.size(); ++i)
                if (started_[i].to != nullptr) return i;
        return rng_.below(started_.size());
    }

    void finish(std::size_t i) {
        const Request r = started_[i];
        started_.erase(started_.begin() + static_cast<std::ptrdiff_t>(i));
        results_.push_back({.id = r.id, .result = run(r)});
    }

    std::int64_t run(const Request& r) {
        const auto address = reinterpret_cast<std::uintptr_t>(r.to != nullptr ? r.to : r.from);
        if (address % 512 != 0 || r.bytes % 512 != 0 || r.offset % 512 != 0) return -EINVAL;
        if (interrupts && rng_.below(5) == 0) return rng_.below(2) == 0 ? -EINTR : -EAGAIN;
        if (r.from != nullptr) {
            ++writes;
            if (bad_writes.contains(r.offset)) return -ENOSPC;
            if (r.offset + r.bytes > disk_.size()) disk_.resize(r.offset + r.bytes);
            std::memcpy(disk_.data() + r.offset, r.from, r.bytes);
            return static_cast<std::int64_t>(r.bytes);
        }
        ++reads;
        if (bad_reads.contains(r.offset)) return -EIO;
        std::size_t n = r.offset >= disk_.size() ? 0 : std::min(r.bytes, disk_.size() - r.offset);
        if (short_reads && n > 512) n = 512 * (1 + rng_.below(n / 512));
        if (n > 0) std::memcpy(r.to, disk_.data() + r.offset, n);
        return static_cast<std::int64_t>(n);
    }

    std::vector<std::byte>& disk_;
    std::size_t capacity_;
    Random rng_;
    std::vector<Request> new_, started_;
    std::deque<Completion> results_;
    bool error_seen_ = false;
};

// Memory whose address is a multiple of 4096, with bytes that nobody may change
// before and after it.
class PageMemory {
public:
    explicit PageMemory(std::size_t bytes) : bytes_(bytes), memory_(bytes / page_bytes + 3) {
        std::ranges::fill(all(), std::byte{0xA5});
    }
    std::span<std::byte> span() { return all().subspan(page_bytes, bytes_); }
    bool edges_are_untouched() {
        const auto a = all();
        const auto same = [](std::byte b) { return b == std::byte{0xA5}; };
        return std::ranges::all_of(a.first(page_bytes), same) && std::ranges::all_of(a.subspan(page_bytes + bytes_), same);
    }

private:
    struct alignas(page_bytes) Page {
        std::byte bytes[page_bytes];
    };
    std::span<std::byte> all() { return {memory_[0].bytes, memory_.size() * page_bytes}; }
    std::size_t bytes_;
    std::vector<Page> memory_;
};

template <class F>
int error_of(F f) {
    try {
        f();
    } catch (const std::system_error& e) {
        return e.code().value();
    }
    return 0;
}

}  // namespace

// ---------------------------------------------------------------- Task 1

namespace {

// Counts the calls, and checks that each block comes back as it went out.
class CountingResource final : public std::pmr::memory_resource {
public:
    std::size_t calls = 0, held = 0, most_held = 0;
    bool wrong = false;
    bool empty() const { return out_.empty(); }

private:
    void* do_allocate(std::size_t bytes, std::size_t alignment) override {
        if (bytes > std::size_t{1} << 30) throw std::bad_alloc();
        void* const p = std::pmr::new_delete_resource()->allocate(bytes, alignment);
        out_[p] = {bytes, alignment};
        ++calls;
        held += bytes;
        most_held = std::max(most_held, held);
        return p;
    }
    void do_deallocate(void* p, std::size_t bytes, std::size_t alignment) override {
        const auto it = out_.find(p);
        if (it == out_.end() || it->second != std::pair(bytes, alignment)) {
            wrong = true;
            return;
        }
        out_.erase(it);
        held -= bytes;
        std::pmr::new_delete_resource()->deallocate(p, bytes, alignment);
    }
    bool do_is_equal(const std::pmr::memory_resource& other) const noexcept override { return this == &other; }
    std::map<void*, std::pair<std::size_t, std::size_t>> out_;
};

}  // namespace

TEST_CASE("task1: every block has its place and its alignment") {
    for (std::size_t first_block : {1, 64, 1000, 4096, 100'000}) {
        CAPTURE(first_block);
        CountingResource upstream;
        {
            Arena arena(first_block, &upstream);
            Random rng(first_block);
            for (int round = 0; round < 4; ++round) {
                struct Given {
                    std::byte* at;
                    std::size_t bytes;
                };
                std::vector<Given> given;
                for (std::size_t i = 0; i < 2000; ++i) {
                    const std::size_t bytes = rng.below(20) == 0 ? rng.below(9000) : rng.below(200);
                    const std::size_t alignment = std::size_t{1} << rng.below(rng.below(20) == 0 ? 13 : 7);
                    auto* const p = static_cast<std::byte*>(arena.allocate(bytes, alignment));
                    REQUIRE(reinterpret_cast<std::uintptr_t>(p) % alignment == 0);
                    for (std::size_t k = 0; k < bytes; ++k) p[k] = mark(i, k);
                    given.push_back({p, bytes});
                }
                bool all_there = true;
                for (std::size_t i = 0; i < given.size(); ++i)
                    for (std::size_t k = 0; k < given[i].bytes; ++k) all_there = all_there && given[i].at[k] == mark(i, k);
                CHECK(all_there);
                arena.deallocate(given[0].at, given[0].bytes, 1);  // does nothing
                arena.release();
            }
        }
        CHECK(upstream.empty());
        CHECK_FALSE(upstream.wrong);
    }
}

TEST_CASE("task1: few calls of upstream, and not too much memory") {
    CountingResource upstream;
    Arena arena(1024, &upstream);
    std::size_t asked = 0;
    for (std::size_t i = 0; i < 100'000; ++i) {
        const std::size_t bytes = 1 + i % 100;
        tira::keep(arena.allocate(bytes, 8));
        asked += (bytes + 7) / 8 * 8;
    }
    CHECK(upstream.calls <= 20);
    CHECK(upstream.most_held <= 4 * asked + 2 * 1024);
}

TEST_CASE("task1: an arena that is used again needs nothing from upstream") {
    CountingResource upstream;
    Arena arena(256, &upstream);
    std::size_t calls = 0;
    for (int round = 0; round < 10; ++round) {
        if (round == 4) calls = upstream.calls;
        for (std::size_t i = 0; i < 5000; ++i) std::memset(arena.allocate(40 + i % 50, 16), 1, 40);
        arena.release();
    }
    CHECK(calls > 0);
    CHECK(upstream.calls == calls);
}

TEST_CASE("task1: large requests, and requests that are too large") {
    CountingResource upstream;
    Arena arena(64, &upstream);
    auto* const small = static_cast<std::byte*>(arena.allocate(10, 1));
    auto* const large = static_cast<std::byte*>(arena.allocate(1'000'000, 64));
    std::memset(small, 1, 10);
    std::memset(large, 2, 1'000'000);
    std::memset(arena.allocate(10, 1), 3, 10);
    CHECK(small[9] == std::byte{1});
    CHECK(large[999'999] == std::byte{2});
    for (std::size_t less : {0, 1, 15, 16, 17, 64, 100, 4096}) {
        volatile std::size_t bytes = std::numeric_limits<std::size_t>::max() - less;
        CHECK_THROWS_AS(tira::keep(arena.allocate(bytes, 16)), std::bad_alloc);
    }
    std::memset(arena.allocate(10, 1), 4, 10);  // the arena still works
}

TEST_CASE("task1: the containers of the library in an arena") {
    CountingResource upstream;
    {
        Arena arena(4096, &upstream);
        const Arena other;
        CHECK(arena.is_equal(arena));
        CHECK_FALSE(arena.is_equal(other));
        std::pmr::map<int, std::pmr::string> names(&arena);
        for (int i = 0; i < 1000; ++i) names.emplace(i * 7 % 1000, std::string(static_cast<std::size_t>(i % 60), 'x'));
        CHECK(names.size() == 1000);
        for (int i = 0; i < 1000; ++i) CHECK(names.at(i * 7 % 1000).size() == static_cast<std::size_t>(i % 60));
        const std::vector<NodeShape> shape = make_document(500, 391);
        CHECK(read_document(build_document(shape, &arena)) == read_document(build_document(shape, &arena)));
    }
    CHECK(upstream.empty());
}

// ---------------------------------------------------------------- Task 2

namespace {

constexpr std::size_t eight_mb = std::size_t{8} << 20;

// Blocks with a pattern in all their bytes.
struct Marked {
    std::byte* at = nullptr;
    std::size_t bytes = 0;
    std::uint64_t number = 0;
    void fill() const {
        for (std::size_t k = 0; k < bytes; ++k) at[k] = mark(number, k);
    }
    bool is_intact() const {
        for (std::size_t k = 0; k < bytes; ++k)
            if (at[k] != mark(number, k)) return false;
        return true;
    }
};

}  // namespace

TEST_CASE("task2: the size and the address of a block") {
    SizeClassHeap heap;
    std::vector<void*> blocks;
    const auto check = [&](std::size_t bytes) {
        CAPTURE(bytes);
        void* const p = heap.allocate(bytes);
        blocks.push_back(p);
        REQUIRE(p != nullptr);
        REQUIRE(reinterpret_cast<std::uintptr_t>(p) % 16 == 0);
        const std::size_t usable = heap.usable_size(p);
        CHECK(usable >= bytes);
        CHECK(usable <= (bytes <= max_small ? class_bytes[class_of(bytes)] + 32 : bytes + 2 * page_bytes));
        std::memset(p, 0xFF, usable);
    };
    for (std::size_t bytes = 0; bytes <= 1200; ++bytes) check(bytes);
    for (std::size_t c = 0; c < class_count; ++c)
        for (std::size_t bytes : {class_bytes[c] - 1, class_bytes[c], class_bytes[c] + 1}) check(bytes);
    for (std::size_t bytes : {20'000, 65'535, 65'536, 65'537, 200'000, 4'194'303, 4'194'304, 5'000'000}) check(bytes);
    std::ranges::sort(blocks);
    CHECK(std::ranges::adjacent_find(blocks) == blocks.end());
    for (void* p : blocks) heap.deallocate(p);
    heap.deallocate(nullptr);
}

TEST_CASE("task2: the blocks do not touch each other, and the memory goes back") {
    const std::size_t before = os::mapped_bytes();
    {
        SizeClassHeap heap;
        Random rng(392);
        std::vector<Marked> slots(3000);
        std::size_t live = 0, most_live = 0, most_held = 0;
        bool intact = true;
        for (std::size_t step = 0; step < 60'000 * effort; ++step) {
            Marked& m = slots[rng.below(slots.size())];
            if (m.at != nullptr) {
                intact = intact && m.is_intact();
                live -= heap.usable_size(m.at);
                heap.deallocate(m.at);
            }
            m = {.at = nullptr, .bytes = rng.below(2000) == 0 ? 16'000 + rng.below(100'000) : request_bytes(rng), .number = step};
            m.at = static_cast<std::byte*>(heap.allocate(m.bytes));
            m.fill();
            live += heap.usable_size(m.at);
            most_live = std::max(most_live, live);
            most_held = std::max(most_held, os::mapped_bytes() - before);
        }
        CHECK(intact);
        CHECK(most_held <= most_live / 4 * 5 + eight_mb);
        for (const Marked& m : slots) heap.deallocate(m.at);
        CHECK(os::mapped_bytes() - before <= eight_mb);
    }
    CHECK(os::mapped_bytes() == before);
}

TEST_CASE("task2: all memory comes from os::map") {
    const std::size_t before = os::mapped_bytes();
    SizeClassHeap heap;
    std::size_t live = 0;
    std::vector<void*> blocks;
    for (std::size_t i = 0; i < 20'000; ++i) {
        blocks.push_back(heap.allocate(i % 1000));
        live += heap.usable_size(blocks.back());
    }
    CHECK(os::mapped_bytes() - before >= live);
    for (void* p : blocks) heap.deallocate(p);
}

TEST_CASE("task2: blocks that came back are used again") {
    const std::size_t before = os::mapped_bytes();
    SizeClassHeap heap;
    // One block in and out, for each class: this must not take new memory each time.
    for (std::size_t c = 0; c < class_count; ++c)
        for (std::size_t i = 0; i < 5000; ++i) heap.deallocate(std::memset(heap.allocate(class_bytes[c]), 1, 16));
    CHECK(os::mapped_bytes() - before <= eight_mb);

    // Fill 20 MB with blocks of one size, give every second one back, and take as many again.
    for (std::size_t bytes : {48, 1000, 16'384}) {
        CAPTURE(bytes);
        std::vector<void*> blocks(20'000'000 / bytes);
        for (void*& p : blocks) p = heap.allocate(bytes);
        const std::size_t full = os::mapped_bytes();
        for (int round = 0; round < 3; ++round) {
            for (std::size_t i = static_cast<std::size_t>(round) % 2; i < blocks.size(); i += 2) heap.deallocate(blocks[i]);
            for (std::size_t i = static_cast<std::size_t>(round) % 2; i < blocks.size(); i += 2) blocks[i] = heap.allocate(bytes);
        }
        CHECK(os::mapped_bytes() <= full + eight_mb);
        std::ranges::sort(blocks);
        CHECK(std::ranges::adjacent_find(blocks) == blocks.end());
        for (void* p : blocks) heap.deallocate(p);
        CHECK(os::mapped_bytes() - before <= eight_mb);
    }
}

TEST_CASE("task2: requests that are too large") {
    SizeClassHeap heap;
    for (std::size_t less : {0, 1, 16, 4095, 4096, 4097, 65'536, 8'388'608}) {
        CAPTURE(less);
        volatile std::size_t bytes = std::numeric_limits<std::size_t>::max() - less;
        // Without keep, the compiler may remove a malloc whose block nobody uses. Then
        // nothing can fail.
        CHECK_THROWS_AS(tira::keep(heap.allocate(bytes)), std::bad_alloc);
    }
    volatile std::size_t half = std::numeric_limits<std::size_t>::max() / 2;
    CHECK_THROWS_AS(tira::keep(heap.allocate(half)), std::bad_alloc);
    heap.deallocate(heap.allocate(100));
}

// ---------------------------------------------------------------- Task 3

TEST_CASE("task3: every thread with its own cache") {
    const std::size_t before = os::mapped_bytes();
    {
        ThreadCachedHeap heap;
        std::atomic<bool> intact{true};
        for (int threads : {1, 2, 4, 7}) {
            CAPTURE(threads);
            std::vector<std::jthread> pool;
            for (int t = 0; t < threads; ++t) {
                pool.emplace_back([&heap, &intact, t] {
                    ThreadCachedHeap::Cache cache(heap);
                    Random rng(3930 + static_cast<std::uint64_t>(t));
                    std::vector<Marked> slots(500);
                    for (std::size_t step = 0; step < 8000 * effort; ++step) {
                        Marked& m = slots[rng.below(slots.size())];
                        if (m.at != nullptr) {
                            if (!m.is_intact()) intact = false;
                            cache.deallocate(m.at);
                        }
                        m = {.at = nullptr, .bytes = rng.below(1000) == 0 ? 20'000 : request_bytes(rng), .number = step};
                        m.at = static_cast<std::byte*>(cache.allocate(m.bytes));
                        if (heap.usable_size(m.at) < m.bytes) intact = false;
                        m.fill();
                    }
                    for (const Marked& m : slots) cache.deallocate(m.at);
                });
            }
        }
        CHECK(intact);
        CHECK(os::mapped_bytes() - before <= eight_mb);
    }
    CHECK(os::mapped_bytes() == before);
}

TEST_CASE("task3: one thread allocates, another one gives back") {
    const std::size_t before = os::mapped_bytes();
    ThreadCachedHeap heap;
    Pipe pipe;
    constexpr std::size_t groups = 100 * effort;
    std::atomic<bool> intact{true};
    std::size_t most_held = 0;
    {
        std::jthread producer([&] {
            ThreadCachedHeap::Cache cache(heap);
            Random rng(3931);
            for (std::size_t g = 0; g < groups; ++g) {
                Pipe::Group group;
                for (std::byte*& p : group) {
                    const std::size_t bytes = 16 + rng.below(2000);
                    p = static_cast<std::byte*>(cache.allocate(bytes));
                    std::memcpy(p, &bytes, sizeof bytes);
                    p[bytes - 1] = std::byte{77};
                }
                pipe.put(group);
            }
        });
        std::jthread consumer([&] {
            ThreadCachedHeap::Cache cache(heap);
            for (std::size_t g = 0; g < groups; ++g) {
                for (std::byte* p : pipe.take()) {
                    std::size_t bytes = 0;
                    std::memcpy(&bytes, p, sizeof bytes);
                    if (bytes > 2016 || (bytes > 16 && p[bytes - 1] != std::byte{77})) intact = false;
                    cache.deallocate(p);
                }
                most_held = std::max(most_held, os::mapped_bytes() - before);
            }
        });
    }
    CHECK(intact);
    CHECK(most_held <= 3 * eight_mb);  // the whole stream has groups * 256 KB
}

TEST_CASE("task3: a cache keeps little, and nothing after its end") {
    const std::size_t before = os::mapped_bytes();
    ThreadCachedHeap heap;
    {
        ThreadCachedHeap::Cache cache(heap);
        for (std::size_t bytes : {16, 100, 1024, 9000, 16'384}) {
            CAPTURE(bytes);
            std::vector<void*> blocks(40'000'000 / bytes);
            for (void*& p : blocks) p = cache.allocate(bytes);
            for (void* p : blocks) cache.deallocate(p);
            CHECK(os::mapped_bytes() - before <= 3 * eight_mb);
        }
    }
    CHECK(os::mapped_bytes() - before <= eight_mb);

    // The blocks of a thread stay when the thread and its cache are gone.
    std::vector<Marked> blocks;
    for (std::uint64_t t = 0; t < 40; ++t) {
        std::jthread([&] {
            ThreadCachedHeap::Cache cache(heap);
            for (std::uint64_t i = 0; i < 300; ++i) cache.deallocate(cache.allocate(1 + i * 50));
            blocks.push_back({.at = static_cast<std::byte*>(cache.allocate(200)), .bytes = 200, .number = t});
            blocks.back().fill();
        }).join();
    }
    CHECK(os::mapped_bytes() - before <= 2 * eight_mb);
    ThreadCachedHeap::Cache cache(heap);
    for (const Marked& m : blocks) {
        CHECK(m.is_intact());
        cache.deallocate(m.at);
    }
    cache.deallocate(nullptr);
    volatile std::size_t much = std::numeric_limits<std::size_t>::max() - 100;
    CHECK_THROWS_AS(tira::keep(cache.allocate(much)), std::bad_alloc);
}

// ---------------------------------------------------------------- Task 4

namespace {

// The rules of heap_usage, in the simplest way.
Usage slow_usage(std::span<const Event> trace, std::span<const std::uint32_t> classes) {
    struct Span {
        std::uint32_t block = 0;  // 0: the number is not in use
        std::uint32_t used = 0;
    };
    std::vector<Span> spans;
    std::map<std::uint32_t, std::pair<std::size_t, std::uint32_t>> in_use;
    for (const auto [block, bytes] : trace) {
        if (bytes == 0) {
            spans[in_use.at(block).first].used -= 1;
            if (spans[in_use.at(block).first].used == 0) spans[in_use.at(block).first].block = 0;
            in_use.erase(block);
            continue;
        }
        const std::uint32_t size = *std::ranges::lower_bound(classes, bytes);
        std::size_t s = 0;
        while (s < spans.size() && !(spans[s].block == size && spans[s].used < 65536 / size)) ++s;
        if (s == spans.size()) {
            s = 0;
            while (s < spans.size() && spans[s].block != 0) ++s;
            if (s == spans.size()) spans.emplace_back();
            spans[s].block = size;
        }
        ++spans[s].used;
        in_use[block] = {s, bytes};
    }
    Usage u;
    for (const auto& [block, place] : in_use) {
        u.live += place.second;
        u.blocks += spans[place.first].block;
    }
    for (const Span& s : spans) u.spans += s.block != 0 ? 65536 : 0;
    return u;
}

}  // namespace

TEST_CASE("task4: heap_usage of small traces") {
    const std::vector<std::uint32_t> classes = {16, 32768, 65536};
    const auto usage = [&](std::vector<Event> trace) { return heap_usage(trace, classes); };
    CHECK(usage({}) == Usage{});
    CHECK(usage({{0, 10}}) == Usage{.live = 10, .blocks = 16, .spans = 65536});
    CHECK(usage({{0, 10}, {0, 0}}) == Usage{});
    CHECK(usage({{0, 40000}, {1, 16}}) == Usage{.live = 40016, .blocks = 65552, .spans = 131072});
    // Two blocks of 32768 fill a span. The third one needs a second span. Then the
    // first span loses a block: the next block goes there and not into the second span.
    CHECK(usage({{0, 20000}, {1, 20000}, {2, 20000}}).spans == 131072);
    CHECK(usage({{0, 20000}, {1, 20000}, {2, 20000}, {0, 0}, {3, 30000}, {2, 0}}) == Usage{.live = 50000, .blocks = 65536, .spans = 65536});
}

TEST_CASE("task4: heap_usage of random traces") {
    Random rng(394);
    for (int round = 0; round < 30; ++round) {
        CAPTURE(round);
        std::vector<std::uint32_t> classes;
        for (std::uint32_t c = 16; c < 65536; c += static_cast<std::uint32_t>(16 * (1 + rng.below(1 + c / 8)))) classes.push_back(c);
        classes.push_back(65536);
        std::vector<Event> trace;
        std::vector<std::uint32_t> live;
        for (std::uint32_t i = 0; i < 1500; ++i) {
            if (!live.empty() && rng.below(100) < (i / 300 % 2 == 0 ? 35u : 65u)) {
                std::swap(live[rng.below(live.size())], live.back());
                trace.push_back({live.back(), 0});
                live.pop_back();
            } else {
                // A block number can come again after its block went back.
                std::uint32_t block = static_cast<std::uint32_t>(rng.below(1500));
                while (std::ranges::contains(live, block)) block = (block + 1) % 1500;
                trace.push_back({block, static_cast<std::uint32_t>(1 + rng.below(rng.below(4) == 0 ? 65536 : 600))});
                live.push_back(block);
            }
        }
        for (std::size_t n : {std::size_t{1500}, std::size_t{1000}, std::size_t{700}}) {
            // The numbers must be below the length of the trace.
            std::vector<Event> part(trace.begin(), trace.begin() + static_cast<std::ptrdiff_t>(n));
            if (std::ranges::all_of(part, [&](const Event& e) { return e.block < n; })) CHECK(heap_usage(part, classes) == slow_usage(part, classes));
        }
        CHECK(heap_usage(trace, classes) == slow_usage(trace, classes));
    }
    const std::vector<Event> service = make_service(2000, 100, 4, 3941);
    CHECK(heap_usage(service, class_bytes) == slow_usage(service, class_bytes));
}

namespace {

void check_classes(std::span<const SizeCount> histogram, std::size_t k, std::uint64_t smallest_waste) {
    CAPTURE(k);
    CAPTURE(histogram.size());
    const std::vector<std::uint32_t> classes = best_classes(histogram, k);
    REQUIRE(classes.size() <= k);
    REQUIRE(!classes.empty());
    REQUIRE(std::ranges::is_sorted(classes, std::ranges::less_equal{}) == (classes.size() == 1 || std::ranges::adjacent_find(classes) == classes.end()));
    REQUIRE(std::ranges::is_sorted(classes));
    REQUIRE(classes.back() == histogram.back().bytes);
    CHECK(internal_waste(histogram, classes) == smallest_waste);
}

}  // namespace

TEST_CASE("task4: best_classes against all possible sets") {
    CHECK(best_classes({}, 5).empty());
    Random rng(395);
    for (int round = 0; round < 200; ++round) {
        const std::size_t n = 1 + rng.below(9);
        const std::vector<SizeCount> h = make_histogram(n, round % 2 == 0 ? 12 : 5000, rng());
        std::vector<std::uint64_t> best(n + 1, std::numeric_limits<std::uint64_t>::max());
        for (std::uint32_t set = 0; set < 1u << (n - 1); ++set) {  // the largest size is always a class
            std::vector<std::uint32_t> classes;
            for (std::size_t i = 0; i + 1 < n; ++i)
                if ((set >> i & 1) != 0) classes.push_back(h[i].bytes);
            classes.push_back(h.back().bytes);
            for (std::size_t k = classes.size(); k <= n; ++k) best[k] = std::min(best[k], internal_waste(h, classes));
        }
        for (std::size_t k = 1; k <= n; ++k) check_classes(h, k, best[k]);
        check_classes(h, n + 3, 0);
    }
}

TEST_CASE("task4: best_classes against the baseline") {
    for (std::size_t n : {50, 137, 400}) {
        for (std::size_t k : {1, 2, 3, 16, 36}) {
            const std::vector<SizeCount> h = make_histogram(n, 16'384, 396 + n * k);
            check_classes(h, k, internal_waste(h, baseline::best_classes(h, k)));
        }
    }
    // Large counts, and all counts equal: many answers are equally good.
    std::vector<SizeCount> large, equal;
    for (std::uint32_t i = 1; i <= 60; ++i) {
        large.push_back({i * 1000, (std::uint64_t{1} << 39) + i * 977});
        equal.push_back({i * 16, 1});
    }
    for (std::size_t k : {1, 2, 7, 59, 60}) {
        check_classes(large, k, internal_waste(large, baseline::best_classes(large, k)));
        check_classes(equal, k, internal_waste(equal, baseline::best_classes(equal, k)));
    }
}

// ---------------------------------------------------------------- Task 5

namespace {

void check_range(SimFile& file, std::uint64_t seed, std::uint64_t offset, std::size_t bytes, std::size_t shift) {
    CAPTURE(offset);
    CAPTURE(bytes);
    CAPTURE(shift);
    PageMemory memory(bytes + shift);
    const std::span<std::byte> out = memory.span().subspan(shift);
    file.first_read = std::numeric_limits<std::uint64_t>::max();
    file.last_read = 0;
    const std::size_t n = read_direct(file, offset, out);
    const std::size_t want = offset >= file.data.size() ? 0 : std::min<std::size_t>(bytes, file.data.size() - offset);
    REQUIRE(n == want);
    CHECK(is_expected(seed, offset, out.first(n)));
    CHECK(memory.edges_are_untouched());
    CHECK(std::ranges::all_of(memory.span().first(shift), [](std::byte b) { return b == std::byte{0xA5}; }));
    CHECK(file.wrong_requests == 0);
    const std::size_t block = std::max<std::size_t>(file.rules().block, 4096);
    if (want > 0) {
        CHECK(file.first_read >= offset / block * block);
        CHECK(file.last_read <= (offset + bytes + block - 1) / block * block);
    }
}

}  // namespace

TEST_CASE("task5: any range, any address, and the rules of the file") {
    for (const DirectRules rules : {DirectRules{4096, 4096}, {512, 512}, {4, 512}, {1, 1}, {512, 4096}}) {
        for (const std::size_t size : {std::size_t{0}, std::size_t{1}, std::size_t{4096}, std::size_t{40'961}, std::size_t{100'000}}) {
            for (int kind = 0; kind < 4; ++kind) {
                CAPTURE(rules.memory);
                CAPTURE(rules.block);
                CAPTURE(size);
                CAPTURE(kind);
                SimFile file(397, rules);
                file.short_transfers = (kind & 1) != 0;
                file.interrupts = (kind & 2) != 0;
                file.data.resize(size);
                expected_bytes(5, 0, file.data);
                Random rng(size + static_cast<std::size_t>(kind));
                for (int i = 0; i < 40; ++i)
                    check_range(file, 5, rng.below(size + 5000), rng.below(rng.below(2) == 0 ? 100 : 60'000), rng.below(3) == 0 ? 0 : rng.below(700));
                check_range(file, 5, 0, size, 0);
                check_range(file, 5, 0, 0, 0);
                check_range(file, 5, 4096, 4096, 0);
                check_range(file, 5, 4095, 2, 1);
            }
        }
    }
}

TEST_CASE("task5: few reads, and none of more than 1 MB") {
    for (const DirectRules rules : {DirectRules{4096, 4096}, {4, 512}}) {
        SimFile file(398, rules);
        file.data.resize(9'000'001);
        expected_bytes(6, 0, file.data);
        for (const auto [offset, bytes, shift] : {std::array<std::size_t, 3>{0, 8 << 20, 0}, {12'345, 7'000'000, 0}, {4096, 5'000'000, 1}, {1, 100, 5}, {777, 3 << 20, 777}}) {
            file.reads = 0;
            file.largest = 0;
            check_range(file, 6, offset, bytes, shift);
            CHECK(file.reads <= bytes / (1 << 20) + 3);
            CHECK(file.largest <= std::size_t{1} << 20);
        }
    }
}

TEST_CASE("task5: a disk that fails") {
    SimFile file(399, {512, 512});
    file.data.resize(3'000'000);
    file.bad_offset = 2'500'000;
    std::vector<std::byte> out(1'000'000);
    CHECK(error_of([&] { (void)read_direct(file, 2'000'000, out); }) == EIO);
    CHECK(error_of([&] { (void)read_direct(file, 1'000'000, out); }) == 0);
}

TEST_CASE("task5: a real file") {
    OsFile file;
    constexpr std::size_t bytes = (std::size_t{3} << 20) + 1234;
    write_test_data(file, bytes, 7);
    const bool direct = file.direct(true);
    if (!direct) MESSAGE("the scratch folder has no direct I/O: this test reads through the page cache");
    CAPTURE(direct);
    Random rng(400);
    for (int i = 0; i < 30; ++i) {
        const std::uint64_t offset = rng.below(bytes + 10'000);
        PageMemory memory(1'500'000);
        const std::size_t shift = rng.below(3) == 0 ? 0 : rng.below(5000), want = rng.below(1'400'000);
        const std::span<std::byte> out = memory.span().subspan(shift, want);
        const std::size_t n = read_direct(file, offset, out);
        REQUIRE(n == (offset >= bytes ? 0 : std::min<std::size_t>(want, bytes - offset)));
        CHECK(is_expected(7, offset, out.first(n)));
        CHECK(memory.edges_are_untouched());
    }
}

// ---------------------------------------------------------------- Task 6

namespace {

std::string payload_of(int thread, std::size_t i) {
    return "thread " + std::to_string(thread) + " record " + std::to_string(i) + std::string(i * 37 % 200, static_cast<char>('a' + thread));
}

// All records are there, and the ones of each thread are in their sequence.
void check_log(std::string_view bytes, int threads, std::size_t records) {
    const Recovered r = recover(bytes);
    CHECK(r.valid_bytes == bytes.size());
    REQUIRE(r.records.size() == static_cast<std::size_t>(threads) * records);
    std::vector<std::size_t> next(static_cast<std::size_t>(threads));
    for (const std::string& record : r.records) {
        const int t = std::stoi(record.substr(7));
        CHECK(record == payload_of(t, next[static_cast<std::size_t>(t)]++));
    }
}

}  // namespace

TEST_CASE("task6: one thread") {
    SimFile file(401);
    file.data.resize(100, std::byte{9});  // the log starts after 100 other bytes
    GroupCommitLog log(file, 100);
    std::uint64_t end = 100;
    for (std::size_t i = 0; i < 50; ++i) {
        const std::string payload = i == 20 ? std::string(1'000'000, 'z') : i == 30 ? "" : payload_of(0, i);
        end += record_header + payload.size();
        CHECK(log.append(payload) == end);
        CHECK(file.durable == end);  // nothing is late
        CHECK(file.data.size() == end);
    }
    const Recovered r = recover(read_file(file, 100));
    REQUIRE(r.records.size() == 50);
    CHECK(r.records[20].size() == 1'000'000);
    CHECK(r.records[30].empty());
    CHECK(r.records[49] == payload_of(0, 49));
    CHECK(file.data[99] == std::byte{9});
}

TEST_CASE("task6: many threads, short writes and interrupts") {
    for (int threads : {2, 8, 16}) {
        CAPTURE(threads);
        SimFile file(402);
        file.short_transfers = file.interrupts = true;
        GroupCommitLog log(file);
        {
            std::vector<std::jthread> pool;
            for (int t = 0; t < threads; ++t)
                pool.emplace_back([&log, t] {
                    for (std::size_t i = 0; i < 100; ++i) log.append(payload_of(t, i));
                });
        }
        check_log(file.image().first, threads, 100);
        CHECK(file.durable == file.data.size());
    }
}

TEST_CASE("task6: one sync for many records") {
    constexpr int threads = 16;
    constexpr std::size_t records = 20;
    SimFile file(403);
    std::atomic<int> inside{0}, running{threads};
    // The disk is slow: a sync ends only when all threads that still run are inside
    // of append, and then some more time goes by.
    file.before_sync = [&] {
        for (int i = 0; i < 2000 && inside.load() < running.load(); ++i) std::this_thread::sleep_for(std::chrono::microseconds(100));
        std::this_thread::sleep_for(std::chrono::microseconds(300));
    };
    GroupCommitLog log(file);
    {
        std::vector<std::jthread> pool;
        for (int t = 0; t < threads; ++t)
            pool.emplace_back([&, t] {
                for (std::size_t i = 0; i < records; ++i) {
                    ++inside;
                    log.append(payload_of(t, i));
                    --inside;
                }
                --running;
            });
    }
    check_log(file.image().first, threads, records);
    CHECK(file.syncs <= threads * records / 4);
    CHECK(file.writes <= file.syncs);  // one write for each group
}

TEST_CASE("task6: a crash at any byte") {
    constexpr int threads = 6;
    constexpr std::size_t records = 20;
    SimFile file(404);
    file.short_transfers = file.interrupts = true;
    file.before_sync = [] { std::this_thread::sleep_for(std::chrono::microseconds(50)); };  // so that others come in the meantime
    GroupCommitLog log(file);
    std::mutex lock;
    std::map<std::uint64_t, std::string> ends;  // for each record, its end in the file and its payload
    std::atomic<int> too_early{0};
    {
        std::vector<std::jthread> pool;
        for (int t = 0; t < threads; ++t)
            pool.emplace_back([&, t] {
                for (std::size_t i = 0; i < records; ++i) {
                    const std::uint64_t end = log.append(payload_of(t, i));
                    if (file.durable_bytes() < end) ++too_early;  // append has returned: nothing can take the record away
                    const std::lock_guard guard(lock);
                    ends.emplace(end, payload_of(t, i));
                }
            });
    }
    CHECK(too_early == 0);
    REQUIRE(ends.size() == threads * records);
    // The power fails, and only the first `cut` bytes are there. Then exactly the
    // records that end before the cut come back.
    const std::string bytes = file.image().first;
    std::size_t wrong = 0;
    for (std::size_t cut = 0; cut <= bytes.size(); cut += cut % 1000 < 100 ? 1 : 11 - effort) {
        const Recovered r = recover(std::string_view(bytes).substr(0, cut));
        const auto last = ends.upper_bound(cut);
        std::size_t i = 0;
        for (auto it = ends.begin(); it != last; ++it, ++i) wrong += i >= r.records.size() || r.records[i] != it->second;
        wrong += r.records.size() != i;
    }
    CHECK(wrong == 0);
}

TEST_CASE("task6: a sync that fails is never a success") {
    for (std::size_t bad_sync : {1, 2, 10}) {
        CAPTURE(bad_sync);
        SimFile file(405);
        file.bad_sync = bad_sync;
        std::mutex lock;
        std::set<std::string> promised;
        std::atomic<int> failures{0}, wrong{0};
        {
            GroupCommitLog log(file);
            std::vector<std::jthread> pool;
            for (int t = 0; t < 8; ++t)
                pool.emplace_back([&, t] {
                    bool failed = false;
                    for (std::size_t i = 0; i < 40; ++i) {
                        try {
                            log.append(payload_of(t, i));
                            if (failed) ++wrong;  // the log is broken, it cannot work again
                            const std::lock_guard guard(lock);
                            promised.insert(payload_of(t, i));
                        } catch (const std::system_error& e) {
                            if (e.code().value() != EIO) ++wrong;
                            failed = true;
                            ++failures;
                        }
                    }
                });
        }
        CHECK(wrong == 0);
        CHECK(failures >= 8);
        CHECK(file.syncs == bad_sync);  // nobody tries again: it would look like a success
        const Recovered r = recover(std::string_view(file.image().first).substr(0, file.durable));
        const std::set<std::string> found(r.records.begin(), r.records.end());
        for (const std::string& p : promised) CHECK(found.contains(p));
    }
}

TEST_CASE("task6: a full disk") {
    SimFile file(406);
    file.first_bad_write = 5;
    GroupCommitLog log(file);
    std::size_t good = 0;
    for (std::size_t i = 0; i < 10; ++i) {
        const int error = error_of([&] { log.append(payload_of(0, i)); });
        CHECK((error == 0 || error == ENOSPC));
        if (error == 0) ++good;
    }
    CHECK(good == 4);
}

TEST_CASE("task6: a real file") {
    OsFile file;
    GroupCommitLog log(file);
    {
        std::vector<std::jthread> pool;
        for (int t = 0; t < 4; ++t)
            pool.emplace_back([&log, t] {
                for (std::size_t i = 0; i < 10; ++i) log.append(payload_of(t, i));
            });
    }
    check_log(read_file(file), 4, 10);
}

// ---------------------------------------------------------------- Task 7

namespace {

// A disk with `pages` pages of test data.
std::vector<std::byte> make_disk(std::size_t pages, std::uint64_t seed) {
    std::vector<std::byte> disk(pages * page_bytes);
    expected_bytes(seed, 0, disk);
    return disk;
}

std::vector<PageId> random_pages(std::size_t n, std::size_t pages, std::uint64_t seed) {
    Random rng(seed);
    std::vector<PageId> list(n);
    for (PageId& p : list) p = static_cast<PageId>(rng.below(pages));
    return list;
}

void check_pages(IoQueue& queue, std::span<const PageId> pages, std::uint64_t seed) {
    PageMemory memory(pages.size() * page_bytes);
    read_pages(queue, pages, memory.span());
    CHECK(queue.in_flight() == 0);
    CHECK(memory.edges_are_untouched());
    std::size_t wrong = 0;
    for (std::size_t i = 0; i < pages.size(); ++i)
        wrong += !is_expected(seed, std::uint64_t{pages[i]} * page_bytes, memory.span().subspan(i * page_bytes, page_bytes));
    CHECK(wrong == 0);
}

}  // namespace

TEST_CASE("task7: read_pages in any sequence") {
    std::vector<std::byte> disk = make_disk(100, 8);
    for (std::size_t capacity : {1, 2, 7, 32, 256}) {
        for (std::size_t n : {0, 1, 2, 31, 32, 33, 300}) {
            for (int kind = 0; kind < 4; ++kind) {
                CAPTURE(capacity);
                CAPTURE(n);
                CAPTURE(kind);
                SimQueue queue(disk, capacity, capacity * n + static_cast<std::size_t>(kind));
                queue.short_reads = (kind & 1) != 0;
                queue.interrupts = (kind & 2) != 0;
                check_pages(queue, random_pages(n, 100, n), 8);
            }
        }
    }
}

TEST_CASE("task7: the queue is full as long as pages wait") {
    std::vector<std::byte> disk = make_disk(200, 9);
    constexpr std::size_t capacity = 32, n = 500;
    SimQueue queue(disk, capacity, 407);
    std::size_t finished = 0, not_full = 0, waits_too_long = 0;
    queue.on_submit = [&](std::size_t wait_for) {
        finished = queue.reads;  // the requests that have finished before this call
        const std::size_t left = n - std::min(n, finished);
        if (left > 2 * capacity && queue.in_flight() < capacity - capacity / 4) ++not_full;
        if (left > 2 * capacity && wait_for > capacity / 2) ++waits_too_long;
    };
    check_pages(queue, random_pages(n, 200, 408), 9);
    CHECK(queue.most_in_flight == capacity);
    CHECK(not_full == 0);
    CHECK(waits_too_long == 0);
}

TEST_CASE("task7: after an error nobody writes into the memory any more") {
    std::vector<std::byte> disk = make_disk(100, 10);
    for (std::uint64_t seed = 0; seed < 50; ++seed) {
        SimQueue queue(disk, 16, seed);
        queue.bad_reads = {40 * page_bytes};
        std::vector<PageId> pages(100);
        std::iota(pages.begin(), pages.end(), PageId{0});
        PageMemory memory(pages.size() * page_bytes);
        CHECK(error_of([&] { read_pages(queue, pages, memory.span()); }) == EIO);
        CHECK(queue.in_flight() == 0);
        CHECK(queue.after_error == 0);

        SimQueue other(disk, 16, seed);
        pages[40] = 100;  // the list has no bad page now, but this one is after the end of the file
        CHECK(error_of([&] { read_pages(other, pages, memory.span()); }) == EIO);
        CHECK(other.in_flight() == 0);
        CHECK(other.after_error == 0);
    }
}

TEST_CASE("task7: with io_uring") {
    if (!Ring::available()) {
        MESSAGE("SKIPPED: this system does not allow io_uring (a container, or /proc/sys/kernel/io_uring_disabled)");
        return;
    }
    OsFile file;
    write_test_data(file, 500 * page_bytes, 11);
    for (const bool direct : {false, true}) {
        CAPTURE(direct);
        if (direct && !file.direct(true)) MESSAGE("the scratch folder has no direct I/O: this test reads through the page cache");
        for (unsigned capacity : {1u, 8u, 64u}) {
            Ring ring(file.descriptor(), capacity);
            check_pages(ring, random_pages(1000, 500, capacity), 11);
            Ring polled(file.descriptor(), capacity, IORING_SETUP_SQPOLL);  // a thread of the kernel takes the requests
            check_pages(polled, random_pages(1000, 500, capacity), 11);
        }
        Ring ring(file.descriptor(), 8);
        const std::vector<PageId> pages = {1, 2, 3, 500, 4, 5, 6, 7, 8, 9, 10, 11};
        PageMemory memory(pages.size() * page_bytes);
        CHECK(error_of([&] { read_pages(ring, pages, memory.span()); }) == EIO);
        CHECK(ring.in_flight() == 0);
    }
}

// ---------------------------------------------------------------- Task 8

namespace {

// The first number of a page: how many times the program has changed it.
std::uint64_t version_of(const std::byte* page) {
    std::uint64_t v = 0;
    std::memcpy(&v, page, sizeof v);
    return v;
}
void set_version(std::byte* page, std::uint64_t v) {
    for (std::size_t at : {std::size_t{0}, page_bytes / 2, page_bytes - sizeof v}) std::memcpy(page + at, &v, sizeof v);
}
bool has_version(const std::byte* page, std::uint64_t v) {
    return version_of(page) == v && version_of(page + page_bytes / 2) == v && version_of(page + page_bytes - sizeof v) == v;
}

// A program that fixes lists of pages, checks them against its own notes, and
// changes some of them.
void use_pool(IoQueue& queue, std::vector<std::uint64_t>& versions, std::size_t frames, std::size_t steps, std::uint64_t seed) {
    UringPool pool(queue, frames);
    Random rng(seed);
    std::size_t wrong = 0;
    for (std::size_t step = 0; step < steps; ++step) {
        std::vector<PageId> pages(1 + rng.below(std::max<std::size_t>(1, frames / 2)));
        for (PageId& p : pages) p = static_cast<PageId>(rng.below(rng.below(3) == 0 ? versions.size() : versions.size() / 4 + 1));
        std::vector<std::byte*> data(pages.size());
        REQUIRE(pool.fix_many(pages, data));
        for (std::size_t i = 0; i < pages.size(); ++i) wrong += !has_version(data[i], versions[pages[i]]);
        for (std::size_t i = 0; i < pages.size(); ++i) {
            const bool change = rng.below(3) == 0;
            if (change) set_version(data[i], ++versions[pages[i]]);
            pool.unfix(pages[i], change);
        }
        if (step % 50 == 49) pool.checkpoint();
    }
    pool.checkpoint();
    CHECK(wrong == 0);
}

struct Pinned {
    std::vector<PageId> pages;
    std::vector<std::byte*> data;
    explicit Pinned(std::vector<PageId> p) : pages(std::move(p)), data(pages.size()) {}
};

std::vector<PageId> pages_from(PageId first, std::size_t n) {
    std::vector<PageId> p(n);
    std::iota(p.begin(), p.end(), first);
    return p;
}

// Fixes the pages, gives each of them the version v, and unfixes them.
void change_pages(UringPool& pool, std::vector<PageId> pages, std::uint64_t v) {
    Pinned p(std::move(pages));
    REQUIRE(pool.fix_many(p.pages, p.data));
    for (std::size_t i = 0; i < p.pages.size(); ++i) {
        set_version(p.data[i], v);
        pool.unfix(p.pages[i], true);
    }
}

}  // namespace

TEST_CASE("task8: the pool against a list of versions") {
    for (std::size_t frames : {1, 2, 8, 60}) {
        for (std::size_t capacity : {1, 4, 128}) {
            for (std::uint64_t seed = 0; seed < 4; ++seed) {
                CAPTURE(frames);
                CAPTURE(capacity);
                CAPTURE(seed);
                constexpr std::size_t pages = 100;
                std::vector<std::byte> disk(pages * page_bytes);
                std::vector<std::uint64_t> versions(pages);
                SimQueue queue(disk, capacity, seed);
                queue.lazy = seed % 2 == 1;
                use_pool(queue, versions, frames, 60 * effort, seed);
                CHECK(queue.in_flight() == 0);
                CHECK_FALSE(queue.two_writes);
                std::size_t wrong = 0;
                for (std::size_t p = 0; p < pages; ++p) wrong += !has_version(disk.data() + p * page_bytes, versions[p]);
                CHECK(wrong == 0);  // after a checkpoint the file has everything
            }
        }
    }
}

TEST_CASE("task8: all reads start together, and no write is waited for") {
    std::vector<std::byte> disk(400 * page_bytes);
    SimQueue queue(disk, 256, 409);
    queue.lazy = true;
    UringPool pool(queue, 64);
    Pinned a(pages_from(0, 60));
    REQUIRE(pool.fix_many(a.pages, a.data));
    CHECK(queue.reads == 60);
    CHECK(queue.most_in_flight >= 60);
    for (const PageId p : a.pages) pool.unfix(p, false);

    change_pages(pool, pages_from(100, 40), 1);  // 40 dirty pages, and all of them must leave now
    change_pages(pool, pages_from(200, 24), 1);
    const std::size_t submits = queue.submits, writes = queue.writes;
    Pinned b(pages_from(300, 60));
    REQUIRE(pool.fix_many(b.pages, b.data));
    CHECK(queue.writes == writes);            // the writes are still on their way,
    CHECK(queue.writes_in_flight() >= 60);    // and all of them have started
    CHECK(queue.submits - submits <= 70);
    for (const PageId p : b.pages) pool.unfix(p, false);

    // The pages come back while their writes are in flight.
    for (const PageId first : {PageId{100}, PageId{200}}) {
        Pinned c(pages_from(first, 24));
        REQUIRE(pool.fix_many(c.pages, c.data));
        for (std::size_t i = 0; i < c.pages.size(); ++i) {
            CHECK(has_version(c.data[i], 1));
            pool.unfix(c.pages[i], false);
        }
    }
    pool.checkpoint();
    CHECK(queue.in_flight() == 0);
    for (PageId p = 100; p < 140; ++p) CHECK(has_version(disk.data() + p * page_bytes, 1));
}

TEST_CASE("task8: a page is changed again while it is written") {
    for (std::uint64_t seed = 0; seed < 100; ++seed) {
        CAPTURE(seed);
        std::vector<std::byte> disk(50 * page_bytes);
        SimQueue queue(disk, 64, seed);
        queue.lazy = seed % 2 == 0;
        {
            UringPool pool(queue, 4);
            for (std::uint64_t v = 1; v <= 6; ++v) {
                change_pages(pool, {7, 8}, v);
                Pinned others(pages_from(static_cast<PageId>(10 + 4 * v), 4));  // pages 7 and 8 lose their frames
                REQUIRE(pool.fix_many(others.pages, others.data));
                for (const PageId p : others.pages) pool.unfix(p, false);
            }
            pool.checkpoint();
            CHECK(has_version(disk.data() + 7 * page_bytes, 6));
            CHECK(has_version(disk.data() + 8 * page_bytes, 6));
            change_pages(pool, {7, 8}, 7);
            Pinned others(pages_from(20, 4));
            REQUIRE(pool.fix_many(others.pages, others.data));
        }
        CHECK(queue.in_flight() == 0);  // the destructor has waited
        CHECK_FALSE(queue.two_writes);
    }
}

TEST_CASE("task8: pins") {
    std::vector<std::byte> disk = make_disk(40, 12);
    SimQueue queue(disk, 16, 410);
    UringPool pool(queue, 8);
    Pinned a({1, 2, 3, 2, 1, 1});  // three pages, six pins
    REQUIRE(pool.fix_many(a.pages, a.data));
    CHECK(queue.reads == 3);
    CHECK(a.data[0] == a.data[4]);
    CHECK(a.data[1] == a.data[3]);
    for (std::size_t i = 0; i < a.pages.size(); ++i) CHECK(is_expected(12, a.pages[i] * page_bytes, {a.data[i], page_bytes}));

    Pinned b(pages_from(10, 6));  // needs six frames, and there are five
    const std::size_t reads = queue.reads;
    CHECK_FALSE(pool.fix_many(b.pages, b.data));
    CHECK(queue.reads == reads);
    pool.unfix(1, false);
    pool.unfix(1, false);
    CHECK_FALSE(pool.fix_many(b.pages, b.data));  // page 1 has one pin left
    pool.unfix(1, false);
    CHECK_THROWS_AS(pool.unfix(1, false), std::logic_error);
    Pinned c({1, 10, 11, 12, 13, 14, 15});  // page 1 is here, but it needs its frame: six other ones, and five frames
    CHECK_FALSE(pool.fix_many(c.pages, c.data));
    REQUIRE(pool.fix_many(b.pages, b.data));
    for (std::size_t i = 0; i < b.pages.size(); ++i) CHECK(is_expected(12, b.pages[i] * page_bytes, {b.data[i], page_bytes}));
    CHECK(is_expected(12, 2 * page_bytes, {a.data[1], page_bytes}));  // the pinned pages did not move
    CHECK(is_expected(12, 3 * page_bytes, {a.data[2], page_bytes}));
}

TEST_CASE("task8: a page that is in the list many times needs one frame") {
    std::vector<std::byte> disk = make_disk(40, 14);
    SimQueue queue(disk, 4, 412);
    UringPool pool(queue, 8);
    Pinned a({1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8});
    REQUIRE(pool.fix_many(a.pages, a.data));
    CHECK(queue.reads == 8);
    for (std::size_t i = 0; i < a.pages.size(); ++i) CHECK(is_expected(14, a.pages[i] * page_bytes, {a.data[i], page_bytes}));
    for (const PageId p : a.pages) pool.unfix(p, false);
    CHECK_THROWS_AS(pool.unfix(8, false), std::logic_error);
}

TEST_CASE("task8: reads and writes that fail") {
    std::vector<std::byte> disk = make_disk(40, 13);
    SimQueue queue(disk, 16, 411);
    UringPool pool(queue, 8);
    Pinned good({1, 2});
    REQUIRE(pool.fix_many(good.pages, good.data));
    queue.bad_reads = {5 * page_bytes};
    Pinned a({1, 4, 5, 6, 5, 4});
    CHECK(error_of([&] { static_cast<void>(pool.fix_many(a.pages, a.data)); }) == EIO);
    CHECK(queue.in_flight() == 0);
    Pinned beyond({1, 3, 40});
    CHECK(error_of([&] { static_cast<void>(pool.fix_many(beyond.pages, beyond.data)); }) == EIO);
    // No pin is left from the two calls: six frames are free.
    queue.bad_reads.clear();
    Pinned b({5, 20, 21, 22, 23, 24});
    REQUIRE(pool.fix_many(b.pages, b.data));
    CHECK(is_expected(13, 5 * page_bytes, {b.data[0], page_bytes}));
    for (const PageId p : b.pages) pool.unfix(p, false);
    CHECK_THROWS_AS(pool.unfix(4, false), std::logic_error);

    queue.bad_writes = {30 * page_bytes};
    change_pages(pool, {30}, 5);
    Pinned c(pages_from(20, 6));  // page 30 has to leave
    const int first = error_of([&] {
        if (pool.fix_many(c.pages, c.data))
            for (const PageId p : c.pages) pool.unfix(p, false);
    });
    CHECK((first == 0 || first == ENOSPC));
    CHECK(error_of([&] { pool.checkpoint(); }) == ENOSPC);
    CHECK(error_of([&] { pool.checkpoint(); }) == ENOSPC);
    CHECK(error_of([&] { static_cast<void>(pool.fix_many(c.pages, c.data)); }) == ENOSPC);
}

TEST_CASE("task8: with io_uring") {
    if (!Ring::available()) {
        MESSAGE("SKIPPED: this system does not allow io_uring (a container, or /proc/sys/kernel/io_uring_disabled)");
        return;
    }
    constexpr std::size_t pages = 300;
    OsFile file;
    const std::vector<std::byte> zeros(pages * page_bytes);
    REQUIRE(file.pwrite(zeros.data(), zeros.size(), 0) == static_cast<std::int64_t>(zeros.size()));
    if (!file.direct(true)) MESSAGE("the scratch folder has no direct I/O: this test uses the page cache");
    std::vector<std::uint64_t> versions(pages);
    {
        Ring ring(file.descriptor(), 128);
        use_pool(ring, versions, 50, 30 * effort, 412);
        CHECK(ring.in_flight() == 0);
    }
    PageMemory memory(pages * page_bytes);
    REQUIRE(file.pread(memory.span().data(), pages * page_bytes, 0) == static_cast<std::int64_t>(pages * page_bytes));
    std::size_t wrong = 0;
    for (std::size_t p = 0; p < pages; ++p) wrong += !has_version(memory.span().data() + p * page_bytes, versions[p]);
    CHECK(wrong == 0);
}
