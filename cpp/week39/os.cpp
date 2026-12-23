#include "os.hpp"

#include <sys/mman.h>
#include <unistd.h>

#include <atomic>
#include <cstdio>
#include <new>

namespace w39::os {

namespace {
std::atomic<std::size_t> mapped{0};
std::atomic<std::uint64_t> calls{0};
}  // namespace

void* map(std::size_t bytes, std::size_t alignment) {
    // mmap gives an address that is a multiple of 4096. For a larger alignment,
    // map more than necessary and give the two ends back.
    const std::size_t extra = alignment > page_bytes ? alignment - page_bytes : 0;
    if (bytes + extra < bytes) throw std::bad_alloc();
    void* const p = ::mmap(nullptr, bytes + extra, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED) throw std::bad_alloc();
    const std::size_t front = -reinterpret_cast<std::uintptr_t>(p) & (alignment - 1);
    std::byte* const start = static_cast<std::byte*>(p) + front;
    if (front != 0) ::munmap(p, front);
    if (extra != front) ::munmap(start + bytes, extra - front);
    mapped.fetch_add(bytes, std::memory_order_relaxed);
    calls.fetch_add(1, std::memory_order_relaxed);
    return start;
}

void unmap(void* address, std::size_t bytes) noexcept {
    ::munmap(address, bytes);
    mapped.fetch_sub(bytes, std::memory_order_relaxed);
}

void prefer_huge_pages(void* address, std::size_t bytes) noexcept { ::madvise(address, bytes, MADV_HUGEPAGE); }

std::size_t mapped_bytes() noexcept { return mapped.load(std::memory_order_relaxed); }
std::uint64_t map_calls() noexcept { return calls.load(std::memory_order_relaxed); }

std::size_t resident_bytes() {
    unsigned long pages = 0;
    if (std::FILE* const f = std::fopen("/proc/self/statm", "r"); f != nullptr) {
        if (std::fscanf(f, "%*u %lu", &pages) != 1) pages = 0;
        std::fclose(f);
    }
    return pages * static_cast<std::size_t>(::sysconf(_SC_PAGESIZE));
}

}  // namespace w39::os
