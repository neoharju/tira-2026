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
#include <bit>
#include <cerrno>
#include <cstddef>
#include <cstring>
#include <limits>
#include <new>
#include <utility>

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

// What the process needs.
struct Process {
    ThreadCachedHeap heap;
    pthread_key_t key;
    Process() {
        ::pthread_key_create(&key, [](void*) {  // the end of a thread: its blocks go back to the heap
            std::launder(reinterpret_cast<Cache*>(me.memory))->~Cache();
            me.state = PerThread::gone;
        });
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
[[maybe_unused]] const int for_fork = ::pthread_atfork([] { process().heap.lock(); }, [] { process().heap.unlock(); }, [] { process().heap.unlock(); });

// Calls f with the cache of this thread.
template <class F>
auto with_cache(F f) {
    if (me.state == PerThread::fresh) [[unlikely]] {
        ::new (me.memory) Cache(process().heap);
        me.state = PerThread::ready;
        ::pthread_setspecific(process().key, &me);  // it can call malloc, and the cache is ready for that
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
    void* const p = allocate(need <= max_small ? std::bit_ceil(need) : need);
    if (reinterpret_cast<std::uintptr_t>(p) % alignment == 0) return p;
    ::free(p);  // more than a page for a large block, or a heap with another layout: say no
    return errno = ENOMEM, nullptr;
}

}  // namespace

#define W39_EXPORT extern "C" __attribute__((visibility("default")))

W39_EXPORT void* malloc(std::size_t bytes) noexcept { return allocate(bytes); }

W39_EXPORT void free(void* p) noexcept {
    if (p != nullptr) with_cache([&](Cache& c) { c.deallocate(p); });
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
    const std::size_t old = process().heap.usable_size(p);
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

W39_EXPORT std::size_t malloc_usable_size(void* p) noexcept { return p == nullptr ? 0 : process().heap.usable_size(p); }
W39_EXPORT void free_sized(void* p, std::size_t) noexcept { ::free(p); }  // C23
W39_EXPORT void free_aligned_sized(void* p, std::size_t, std::size_t) noexcept { ::free(p); }
