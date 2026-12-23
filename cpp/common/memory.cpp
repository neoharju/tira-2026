// Counts the memory that a program takes with new. The tests use this to check
// that a function needs only a little memory, or that it does not copy a list.
#include <cstddef>
#include <cstdlib>
#include <new>

#include "testing.hpp"

namespace {
bool counting = false;
std::size_t now = 0;
tira::Memory memory;

// Each block begins with its size. 16 bytes keep the alignment that new promises.
constexpr std::size_t kHeader = 16;

void* take(std::size_t size) {
    auto* block = static_cast<std::byte*>(std::malloc(size + kHeader));
    if (block == nullptr) throw std::bad_alloc();
    *reinterpret_cast<std::size_t*>(block) = size;
    if (counting) {
        now += size;
        memory.total += size;
        memory.allocations++;
        memory.peak = memory.peak > now ? memory.peak : now;
    }
    return block + kHeader;
}

void give_back(void* pointer) {
    if (pointer == nullptr) return;
    auto* block = static_cast<std::byte*>(pointer) - kHeader;
    std::size_t size = *reinterpret_cast<std::size_t*>(block);
    if (counting) now -= size < now ? size : now;  // a block from before the start does not count
    std::free(block);
}
}  // namespace

void* operator new(std::size_t size) { return take(size); }
void* operator new[](std::size_t size) { return take(size); }
void operator delete(void* pointer) noexcept { give_back(pointer); }
void operator delete[](void* pointer) noexcept { give_back(pointer); }
void operator delete(void* pointer, std::size_t) noexcept { give_back(pointer); }
void operator delete[](void* pointer, std::size_t) noexcept { give_back(pointer); }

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
