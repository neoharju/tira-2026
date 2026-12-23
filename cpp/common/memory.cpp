// Counts the memory that a program takes with new. The tests use this to check
// that a function needs only a little memory, or that it does not copy a list.
#include <cstddef>
#include <cstdlib>
#include <new>

#include "testing.hpp"

// AddressSanitizer reports a program that reads or writes in a region that we forbid.
#if defined(__SANITIZE_ADDRESS__) && __has_include(<sanitizer/asan_interface.h>)
#include <sanitizer/asan_interface.h>
#else
#define ASAN_POISON_MEMORY_REGION(address, size) (static_cast<void>(address), static_cast<void>(size))
#define ASAN_UNPOISON_MEMORY_REGION(address, size) (static_cast<void>(address), static_cast<void>(size))
#endif

namespace {
bool counting = false;
std::size_t now = 0;
tira::Memory memory;

// Each block begins with its size. 16 bytes keep the alignment that new promises. The
// program must not touch them, so an index like -1 is still reported.
constexpr std::size_t kHeader = 16;

void* take_or_null(std::size_t size) noexcept {
    auto* block = static_cast<std::byte*>(std::malloc(size + kHeader));
    if (block == nullptr) return nullptr;
    *reinterpret_cast<std::size_t*>(block) = size;
    ASAN_POISON_MEMORY_REGION(block, kHeader);
    if (counting) {
        now += size;
        memory.total += size;
        memory.allocations++;
        memory.peak = memory.peak > now ? memory.peak : now;
    }
    return block + kHeader;
}

void* take(std::size_t size) {
    void* pointer = take_or_null(size);
    if (pointer == nullptr) throw std::bad_alloc();
    return pointer;
}

void give_back(void* pointer) noexcept {
    if (pointer == nullptr) return;
    auto* block = static_cast<std::byte*>(pointer) - kHeader;
    ASAN_UNPOISON_MEMORY_REGION(block, kHeader);
    std::size_t size = *reinterpret_cast<std::size_t*>(block);
    if (counting) now -= size < now ? size : now;  // a block from before the start does not count
    std::free(block);
}
}  // namespace

void* operator new(std::size_t size) { return take(size); }
void* operator new[](std::size_t size) { return take(size); }
// These two return a null pointer if there is no memory. std::stable_sort uses them.
void* operator new(std::size_t size, const std::nothrow_t&) noexcept { return take_or_null(size); }
void* operator new[](std::size_t size, const std::nothrow_t&) noexcept { return take_or_null(size); }
void operator delete(void* pointer) noexcept { give_back(pointer); }
void operator delete[](void* pointer) noexcept { give_back(pointer); }
void operator delete(void* pointer, std::size_t) noexcept { give_back(pointer); }
void operator delete[](void* pointer, std::size_t) noexcept { give_back(pointer); }
void operator delete(void* pointer, const std::nothrow_t&) noexcept { give_back(pointer); }
void operator delete[](void* pointer, const std::nothrow_t&) noexcept { give_back(pointer); }

namespace tira {
void start_counting_memory() {
    now = 0;
    memory = {};
    counting = true;
}

Memory stop_counting_memory() {
    counting = false;
    return memory;
}
}  // namespace tira
