// Week 39: memory from the operating system. The heaps of tasks 2 and 3 take
// their pages here and nowhere else. The tests count these pages.
#pragma once
#include <cstddef>
#include <cstdint>

namespace w39::os {

inline constexpr std::size_t page_bytes = 4096;

// Maps `bytes` bytes of zeros. The address is a multiple of `alignment`, a power
// of two and at least page_bytes. `bytes` is a multiple of page_bytes, and not 0.
// Throws std::bad_alloc if the system has no memory. A call costs some
// microseconds, and then each page costs a page fault when it is touched the
// first time. Any thread can call it.
[[nodiscard]] void* map(std::size_t bytes, std::size_t alignment = page_bytes);

// Gives a mapping back: the address and the size of one call of map.
void unmap(void* address, std::size_t bytes) noexcept;

// Asks for pages of 2 MB for a part of a mapping (madvise). It is only a wish.
void prefer_huge_pages(void* address, std::size_t bytes) noexcept;

// The bytes that are mapped now, and the calls of map since the program started.
[[nodiscard]] std::size_t mapped_bytes() noexcept;
[[nodiscard]] std::uint64_t map_calls() noexcept;

// The physical memory that this process has now, in bytes (its resident set).
[[nodiscard]] std::size_t resident_bytes();

}  // namespace w39::os
