// Bonus: the heap of task 3 as the malloc of other programs.
//
//   LD_PRELOAD=build/release/week39/libw39_malloc.so PYTHONMALLOC=malloc python3 script.py
//
// The dynamic linker looks for the names malloc, free, ... in this library first.
// So the program and all its libraries take their memory from your heap. This needs
// your tasks 2 and 3: the heap of the starting code is malloc itself, and a malloc
// that calls itself does not come back.
#include <malloc.h>
#include <pthread.h>
#include <stdlib.h>

#include <algorithm>
#include <atomic>
#include <bit>
#include <cerrno>
#include <cstddef>
#include <cstring>
#include <limits>
#include <mutex>
#include <new>
#include <utility>

#include "os.hpp"
#include "task3_thread_cache.hpp"

namespace {

using w39::max_small;
using w39::os::page_bytes;
using w39::ThreadCachedHeap;
using Cache = ThreadCachedHeap::Cache;

// What a thread needs. The linker gives this memory to each thread at its start: a
// variable that is made at its first use would need malloc.
struct PerThread {
    enum State : unsigned char { fresh, ready, gone };
    alignas(Cache) std::byte memory[sizeof(Cache)];
    State state;
    bool inside;  // this thread is inside the heap now
};
[[gnu::tls_model("initial-exec")]] constinit thread_local PerThread me{};

struct Process;
Process& process();

void lock_for_fork();
void unlock_for_fork();

// What the process needs.
struct Process {
    struct AlignedBlock {
        void* ptr;
        std::size_t bytes;
    };

    ThreadCachedHeap heap;
    pthread_key_t key{};
    // 0 = unregistered, 1 = registering, 2 = registered.
    std::atomic<int> atfork_state{0};
    alignas(64) std::atomic<std::size_t> aligned_count{0};
    alignas(64) std::mutex aligned_lock;
    AlignedBlock* aligned_blocks = nullptr;
    std::size_t aligned_size = 0;
    std::size_t aligned_cap = 0;

    Process() {
        ::pthread_key_create(&key, [](void*) {  // the end of a thread: its blocks go back to the heap
            // Mark the thread cache gone BEFORE running ~Cache() so any nested free/malloc
            // during teardown cannot re-enter a half-destroyed Cache.
            me.state = PerThread::gone;
            const bool was_inside = std::exchange(me.inside, true);
            std::launder(reinterpret_cast<Cache*>(me.memory))->~Cache();
            me.inside = was_inside;
        });
        // Register fork handlers on first heap initialization (before global dynamic init).
        // Guard me.inside so a recursive malloc inside pthread_atfork cannot deadlock on
        // the Meyers singleton guard; ensure_atfork() retries once the cache is ready if needed.
        const bool was_inside = std::exchange(me.inside, true);
        if (::pthread_atfork(lock_for_fork, unlock_for_fork, unlock_for_fork) == 0) {
            atfork_state.store(2, std::memory_order_release);
        }
        me.inside = was_inside;
    }

    void ensure_atfork() {
        if (atfork_state.load(std::memory_order_acquire) == 2) return;
        int expected = 0;
        if (atfork_state.compare_exchange_strong(expected, 1, std::memory_order_acq_rel)) {
            const int rc = ::pthread_atfork(lock_for_fork, unlock_for_fork, unlock_for_fork);
            atfork_state.store(rc == 0 ? 2 : 0, std::memory_order_release);
        }
    }

    void record_aligned(void* p, std::size_t bytes) {
        const std::lock_guard lock(aligned_lock);
        if (aligned_size == aligned_cap) {
            const std::size_t next_cap = aligned_cap == 0 ? page_bytes / sizeof(AlignedBlock) : aligned_cap * 2;
            const std::size_t next_bytes = next_cap * sizeof(AlignedBlock);
            auto* const next = static_cast<AlignedBlock*>(w39::os::map(next_bytes));
            if (aligned_blocks != nullptr) {
                std::memcpy(next, aligned_blocks, aligned_size * sizeof(AlignedBlock));
                w39::os::unmap(aligned_blocks, aligned_cap * sizeof(AlignedBlock));
            }
            aligned_blocks = next;
            aligned_cap = next_cap;
        }
        aligned_blocks[aligned_size++] = {p, bytes};
        aligned_count.fetch_add(1, std::memory_order_release);
    }

    bool free_aligned(void* p) noexcept {
        if (aligned_count.load(std::memory_order_acquire) == 0) return false;
        if ((reinterpret_cast<std::uintptr_t>(p) & (page_bytes - 1)) != 0) return false;
        std::size_t bytes = 0;
        {
            const std::lock_guard lock(aligned_lock);
            for (std::size_t i = 0; i < aligned_size; ++i) {
                if (aligned_blocks[i].ptr == p) {
                    bytes = aligned_blocks[i].bytes;
                    aligned_blocks[i] = aligned_blocks[--aligned_size];
                    aligned_count.fetch_sub(1, std::memory_order_release);
                    break;
                }
            }
        }
        if (bytes == 0) return false;
        w39::os::unmap(p, bytes);
        return true;
    }

    std::size_t aligned_usable_size(const void* p) noexcept {
        if (aligned_count.load(std::memory_order_acquire) == 0) return 0;
        if ((reinterpret_cast<std::uintptr_t>(p) & (page_bytes - 1)) != 0) return 0;
        const std::lock_guard lock(aligned_lock);
        for (std::size_t i = 0; i < aligned_size; ++i)
            if (aligned_blocks[i].ptr == p) return aligned_blocks[i].bytes;
        return 0;
    }
};

// It starts at the first malloc, long before main. It never ends: other destructors
// still call free when ours would be done.
Process& process() {
    alignas(Process) static std::byte memory[sizeof(Process)];
    static Process& p = *::new (memory) Process;
    return p;
}

// fork copies one thread, and the heap as it is at this moment. So no other thread may
// be inside the heap then: the child would wait for its lock for ever.
void lock_for_fork() {
    Process& p = process();
    p.heap.lock();
    p.aligned_lock.lock();
}

void unlock_for_fork() {
    Process& p = process();
    p.aligned_lock.unlock();
    p.heap.unlock();
}

std::size_t usable_size_of(const void* p) noexcept {
    if (const std::size_t n = process().aligned_usable_size(p); n != 0) return n;
    return process().heap.usable_size(p);
}

// Calls f with the cache of this thread.
template <class F>
auto with_cache(F f) {
    if (me.state == PerThread::fresh) [[unlikely]] {
        Process& p = process();
        ::new (me.memory) Cache(p.heap);
        me.state = PerThread::ready;
        ::pthread_setspecific(p.key, &me);  // it can call malloc, and the cache is ready for that
        p.ensure_atfork();
    }
    if (me.state == PerThread::ready) [[likely]] return f(*std::launder(reinterpret_cast<Cache*>(me.memory)));
    Cache for_one_call(process().heap);  // the thread is at its end, but some library still cleans up
    return f(for_one_call);
}

void* allocate(std::size_t bytes) noexcept {
    // The heap says bad_alloc with an exception, and an exception needs memory too. It
    // gets none here, and the C++ library then takes it from its reserve.
    if (me.inside) return nullptr;
    return with_cache([&](Cache& c) -> void* {
        me.inside = true;
        void* p = nullptr;
        try {
            p = c.allocate(bytes);
        } catch (const std::bad_alloc&) {
            errno = ENOMEM;
        }
        me.inside = false;
        return p;
    });
}

void* allocate_aligned(std::size_t alignment, std::size_t bytes) noexcept {
    if (!std::has_single_bit(alignment)) return errno = EINVAL, nullptr;
    if (alignment <= 16) return allocate(bytes);
    // A span starts at a multiple of 64 KB. So if the size of its blocks is a power of
    // two, the addresses are multiples of the size. A large block starts at a page.
    const std::size_t need = std::max(bytes, alignment);
    if (need <= max_small || alignment <= page_bytes) {
        void* const p = allocate(need <= max_small ? std::bit_ceil(need) : need);
        if (p == nullptr) return nullptr;
        if (reinterpret_cast<std::uintptr_t>(p) % alignment == 0) return p;
        ::free(p);
    }
    // Over-aligned (> 4096 B) or custom-layout fallback: map directly with os::map
    // (which over-allocates and trims prefix/suffix via munmap) and track for free/realloc.
    if (me.inside) return errno = ENOMEM, nullptr;
    const std::size_t min_bytes = std::max<std::size_t>(bytes, 1);
    if (min_bytes > std::numeric_limits<std::size_t>::max() - (page_bytes - 1)) return errno = ENOMEM, nullptr;
    const std::size_t mapped = (min_bytes + page_bytes - 1) & ~(page_bytes - 1);
    const std::size_t map_align = std::max(alignment, page_bytes);
    me.inside = true;
    void* p = nullptr;
    try {
        p = w39::os::map(mapped, map_align);
        process().record_aligned(p, mapped);
    } catch (const std::bad_alloc&) {
        if (p != nullptr) {
            w39::os::unmap(p, mapped);
            p = nullptr;
        }
        errno = ENOMEM;
    }
    me.inside = false;
    if (p != nullptr) process().ensure_atfork();
    return p;
}

}  // namespace

#define W39_EXPORT extern "C" __attribute__((visibility("default")))

W39_EXPORT void* malloc(std::size_t bytes) noexcept { return allocate(bytes); }

W39_EXPORT void free(void* p) noexcept {
    if (p == nullptr) return;
    if (process().free_aligned(p)) return;
    with_cache([&](Cache& c) { c.deallocate(p); });
}

W39_EXPORT void* calloc(std::size_t count, std::size_t bytes) noexcept {
    if (bytes != 0 && count > std::numeric_limits<std::size_t>::max() / bytes) return errno = ENOMEM, nullptr;
    const std::size_t total = count * bytes;
    void* const p = allocate(total);
    // Zero all allocated bytes, including large blocks: SizeClassHeap does not
    // guarantee whether a large block came from a fresh OS mapping or a cached one.
    if (p != nullptr && total > 0) std::memset(p, 0, total);
    return p;
}

W39_EXPORT void* realloc(void* p, std::size_t bytes) noexcept {
    if (p == nullptr) return allocate(bytes);
    if (bytes == 0) return ::free(p), nullptr;
    const std::size_t old = usable_size_of(p);
    if (bytes <= old && bytes >= old / 2) return p;
    void* const q = allocate(bytes);
    if (q == nullptr) return bytes <= old ? p : nullptr;
    std::memcpy(q, p, std::min(old, bytes));
    ::free(p);
    return q;
}

W39_EXPORT void* memalign(std::size_t alignment, std::size_t bytes) noexcept { return allocate_aligned(alignment, bytes); }
W39_EXPORT void* aligned_alloc(std::size_t alignment, std::size_t bytes) noexcept { return allocate_aligned(alignment, bytes); }
W39_EXPORT void* valloc(std::size_t bytes) noexcept { return allocate_aligned(page_bytes, bytes); }
W39_EXPORT void* pvalloc(std::size_t bytes) noexcept {
    if (bytes > std::numeric_limits<std::size_t>::max() - page_bytes + 1) return errno = ENOMEM, nullptr;
    return allocate_aligned(page_bytes, (bytes + page_bytes - 1) / page_bytes * page_bytes);
}
W39_EXPORT int posix_memalign(void** result, std::size_t alignment, std::size_t bytes) noexcept {
    const int before = errno;
    void* const p = alignment % sizeof(void*) != 0 ? (errno = EINVAL, nullptr) : allocate_aligned(alignment, bytes);
    if (p == nullptr) return std::exchange(errno, before);
    *result = p;
    return 0;
}

W39_EXPORT std::size_t malloc_usable_size(void* p) noexcept { return p == nullptr ? 0 : usable_size_of(p); }
W39_EXPORT void free_sized(void* p, std::size_t) noexcept { ::free(p); }  // C23
W39_EXPORT void free_aligned_sized(void* p, std::size_t, std::size_t) noexcept { ::free(p); }
