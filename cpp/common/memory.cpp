// Counts the memory that a program takes with new. The tests use this to check
// that a function needs only a little memory, or that it does not copy a list.
#include "memory.hpp"

#include <atomic>
#include <bit>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <new>

// AddressSanitizer reports a program that reads or writes in a region that we forbid.
#if defined(__has_feature)
#define TIRA_HAS_ASAN __has_feature(address_sanitizer)
#else
#define TIRA_HAS_ASAN 0
#endif
#if (defined(__SANITIZE_ADDRESS__) || TIRA_HAS_ASAN) && __has_include(<sanitizer/asan_interface.h>)
#include <sanitizer/asan_interface.h>
#else
#define ASAN_POISON_MEMORY_REGION(address, size) (static_cast<void>(address), static_cast<void>(size))
#define ASAN_UNPOISON_MEMORY_REGION(address, size) (static_cast<void>(address), static_cast<void>(size))
#endif

namespace {

std::atomic<bool> counting{false};
std::atomic<std::size_t> now{0};
std::atomic<std::size_t> total_bytes{0};
std::atomic<std::size_t> total_allocations{0};
std::atomic<std::size_t> peak_bytes{0};

// Each block stores its requested size and a magic/kind/alignment tag right before
// the returned pointer. 16 bytes preserve __STDCPP_DEFAULT_NEW_ALIGNMENT__, and we
// poison the prefix under ASan so an index like -1 is still caught.
struct Header {
    std::size_t size;
    std::uint64_t tag;
};

constexpr std::size_t kHeader = sizeof(Header) >= __STDCPP_DEFAULT_NEW_ALIGNMENT__
                                    ? sizeof(Header)
                                    : __STDCPP_DEFAULT_NEW_ALIGNMENT__;
constexpr std::ptrdiff_t kHeaderSize = static_cast<std::ptrdiff_t>(sizeof(Header));
static_assert(kHeader >= __STDCPP_DEFAULT_NEW_ALIGNMENT__ && kHeader >= sizeof(Header));
static_assert(kHeader <= alignof(std::max_align_t));
static_assert(std::has_single_bit(kHeader));

constexpr std::uint64_t kMagicMask = 0xFFFFFFFFFFFF0000ULL;
constexpr std::uint64_t kMagic = 0x746972614D450000ULL;
constexpr std::uint64_t kFreedMagic = 0x7469726146520000ULL;
constexpr std::uint64_t kArrayBit = 0x1ULL;
constexpr std::uint64_t kAlignedBit = 0x2ULL;
constexpr unsigned kAlignShift = 8;
constexpr std::uint64_t kAlignLogMask = 0x3FULL;

constexpr std::uint64_t make_tag(bool is_array, bool is_aligned, std::size_t raw_align) noexcept {
    const auto align_log2 = static_cast<std::uint64_t>(std::countr_zero(raw_align)) & kAlignLogMask;
    return kMagic | (is_array ? kArrayBit : 0ULL) | (is_aligned ? kAlignedBit : 0ULL) | (align_log2 << kAlignShift);
}

void record_alloc(std::size_t size) noexcept {
    if (!counting.load(std::memory_order_acquire)) return;
    const std::size_t cur = now.fetch_add(size, std::memory_order_acq_rel) + size;
    total_bytes.fetch_add(size, std::memory_order_release);
    total_allocations.fetch_add(1, std::memory_order_release);
    std::size_t prev_peak = peak_bytes.load(std::memory_order_relaxed);
    while (cur > prev_peak &&
           !peak_bytes.compare_exchange_weak(prev_peak, cur, std::memory_order_release, std::memory_order_relaxed)) {
    }
}

void record_free(std::size_t size) noexcept {
    if (!counting.load(std::memory_order_acquire)) return;
    // A block allocated before start_counting_memory() clamps current usage at 0.
    std::size_t cur = now.load(std::memory_order_relaxed);
    while (cur > 0) {
        const std::size_t next = size < cur ? cur - size : 0;
        if (now.compare_exchange_weak(cur, next, std::memory_order_release, std::memory_order_relaxed)) break;
    }
}

void* take_or_null(std::size_t size, bool is_array, bool has_align, std::size_t raw_align) noexcept {
    constexpr std::size_t kMaxSize = std::numeric_limits<std::size_t>::max();
    if (has_align && (raw_align == 0 || !std::has_single_bit(raw_align))) return nullptr;

    const std::size_t recorded_align = has_align ? raw_align : kHeader;
    const std::size_t eff_align = has_align && raw_align > kHeader ? raw_align : kHeader;
    if (eff_align > (kMaxSize >> 1)) return nullptr;

    // Allocate at least 1 byte of payload so operator new(0) returns a unique in-bounds pointer.
    const std::size_t payload = size == 0 ? 1 : size;
    if (payload > kMaxSize - eff_align) return nullptr;

    std::byte* base = nullptr;
    if (!has_align || eff_align == kHeader) {
        base = static_cast<std::byte*>(std::malloc(kHeader + payload));
    } else {
        const std::size_t raw_total = eff_align + payload;
        if (raw_total > kMaxSize - (eff_align - 1)) return nullptr;
        const std::size_t alloc_bytes = (raw_total + (eff_align - 1)) & ~(eff_align - 1);
        base = static_cast<std::byte*>(std::aligned_alloc(eff_align, alloc_bytes));
    }
    if (base == nullptr) return nullptr;

    std::byte* user = base + eff_align;
    const Header hdr{size, make_tag(is_array, has_align, recorded_align)};
    std::memcpy(user - kHeaderSize, &hdr, sizeof(hdr));
    ASAN_POISON_MEMORY_REGION(base, eff_align);

    record_alloc(size);
    return user;
}

void* take(std::size_t size, bool is_array, bool has_align, std::size_t raw_align) {
    if (has_align && (raw_align == 0 || !std::has_single_bit(raw_align))) throw std::bad_alloc();
    for (;;) {
        if (void* pointer = take_or_null(size, is_array, has_align, raw_align)) return pointer;
        const std::new_handler handler = std::get_new_handler();
        if (handler == nullptr) throw std::bad_alloc();
        handler();
    }
}

void* take_nothrow(std::size_t size, bool is_array, bool has_align, std::size_t raw_align) noexcept {
    try {
        return take(size, is_array, has_align, raw_align);
    } catch (const std::bad_alloc&) {
        return nullptr;
    }
}

void give_back(void* pointer, bool is_array, bool has_size, std::size_t expected_size, bool has_align,
               std::size_t expected_align) noexcept {
    if (pointer == nullptr) return;
    auto* user = static_cast<std::byte*>(pointer);
    auto* hdr_ptr = user - kHeaderSize;

    ASAN_UNPOISON_MEMORY_REGION(hdr_ptr, sizeof(Header));
    Header hdr{};
    std::memcpy(&hdr, hdr_ptr, sizeof(hdr));

    if ((hdr.tag & kMagicMask) == kFreedMagic) {
#if defined(__SANITIZE_ADDRESS__) || TIRA_HAS_ASAN
        // Reconstruct base and forward to free() so ASan prints the full alloc / 1st-free / 2nd-free trace.
        const auto freed_align_log2 = static_cast<unsigned>((hdr.tag >> kAlignShift) & kAlignLogMask);
        const std::size_t freed_align = std::size_t{1} << freed_align_log2;
        const std::size_t freed_eff = freed_align > kHeader ? freed_align : kHeader;
        std::free(user - static_cast<std::ptrdiff_t>(freed_eff));
#endif
        std::fprintf(stderr, "tira/memory: double delete detected\n");
        std::abort();
    }

    if ((hdr.tag & kMagicMask) != kMagic) {
        ASAN_POISON_MEMORY_REGION(hdr_ptr, sizeof(Header));
        std::fprintf(stderr, "tira/memory: invalid delete (pointer not from operator new or corrupted header)\n");
        std::abort();
    }

    const bool alloc_array = (hdr.tag & kArrayBit) != 0;
    const bool alloc_aligned = (hdr.tag & kAlignedBit) != 0;
    const auto align_log2 = static_cast<unsigned>((hdr.tag >> kAlignShift) & kAlignLogMask);
    const std::size_t recorded_align = std::size_t{1} << align_log2;
    const std::size_t eff_align = recorded_align > kHeader ? recorded_align : kHeader;

    if (alloc_array != is_array) {
        std::fprintf(stderr, "tira/memory: alloc-dealloc-mismatch (%s deleted with %s)\n",
                     alloc_array ? "new[]" : "new", is_array ? "delete[]" : "delete");
        std::abort();
    }
    if (alloc_aligned != has_align || (has_align && expected_align != recorded_align)) {
        std::fprintf(stderr, "tira/memory: alignment mismatch in operator delete\n");
        std::abort();
    }
    if (has_size && hdr.size != expected_size) {
        std::fprintf(stderr, "tira/memory: sized-delete mismatch (allocated %zu bytes, deleted with %zu bytes)\n",
                     hdr.size, expected_size);
        std::abort();
    }

    std::byte* base = user - static_cast<std::ptrdiff_t>(eff_align);
    // Mark header as freed (preserving align_log2) to distinguish double-delete from wild pointers.
    const Header cleared{0, kFreedMagic | (hdr.tag & (kAlignLogMask << kAlignShift))};
    std::memcpy(hdr_ptr, &cleared, sizeof(cleared));
    ASAN_UNPOISON_MEMORY_REGION(base, eff_align);

    record_free(hdr.size);
    std::free(base);
}

}  // namespace

void* operator new(std::size_t size) { return take(size, false, false, kHeader); }
void* operator new[](std::size_t size) { return take(size, true, false, kHeader); }
// These return a null pointer if there is no memory. std::stable_sort uses them.
void* operator new(std::size_t size, const std::nothrow_t&) noexcept { return take_nothrow(size, false, false, kHeader); }
void* operator new[](std::size_t size, const std::nothrow_t&) noexcept { return take_nothrow(size, true, false, kHeader); }

void* operator new(std::size_t size, std::align_val_t al) {
    return take(size, false, true, static_cast<std::size_t>(al));
}
void* operator new[](std::size_t size, std::align_val_t al) {
    return take(size, true, true, static_cast<std::size_t>(al));
}
void* operator new(std::size_t size, std::align_val_t al, const std::nothrow_t&) noexcept {
    return take_nothrow(size, false, true, static_cast<std::size_t>(al));
}
void* operator new[](std::size_t size, std::align_val_t al, const std::nothrow_t&) noexcept {
    return take_nothrow(size, true, true, static_cast<std::size_t>(al));
}

void operator delete(void* pointer) noexcept { give_back(pointer, false, false, 0, false, 0); }
void operator delete[](void* pointer) noexcept { give_back(pointer, true, false, 0, false, 0); }
void operator delete(void* pointer, std::size_t size) noexcept { give_back(pointer, false, true, size, false, 0); }
void operator delete[](void* pointer, std::size_t size) noexcept { give_back(pointer, true, true, size, false, 0); }
void operator delete(void* pointer, const std::nothrow_t&) noexcept { give_back(pointer, false, false, 0, false, 0); }
void operator delete[](void* pointer, const std::nothrow_t&) noexcept { give_back(pointer, true, false, 0, false, 0); }

void operator delete(void* pointer, std::align_val_t al) noexcept {
    give_back(pointer, false, false, 0, true, static_cast<std::size_t>(al));
}
void operator delete[](void* pointer, std::align_val_t al) noexcept {
    give_back(pointer, true, false, 0, true, static_cast<std::size_t>(al));
}
void operator delete(void* pointer, std::size_t size, std::align_val_t al) noexcept {
    give_back(pointer, false, true, size, true, static_cast<std::size_t>(al));
}
void operator delete[](void* pointer, std::size_t size, std::align_val_t al) noexcept {
    give_back(pointer, true, true, size, true, static_cast<std::size_t>(al));
}
void operator delete(void* pointer, std::align_val_t al, const std::nothrow_t&) noexcept {
    give_back(pointer, false, false, 0, true, static_cast<std::size_t>(al));
}
void operator delete[](void* pointer, std::align_val_t al, const std::nothrow_t&) noexcept {
    give_back(pointer, true, false, 0, true, static_cast<std::size_t>(al));
}

namespace tira {

void start_counting_memory() noexcept {
    counting.store(false, std::memory_order_release);
    now.store(0, std::memory_order_relaxed);
    total_bytes.store(0, std::memory_order_relaxed);
    total_allocations.store(0, std::memory_order_relaxed);
    peak_bytes.store(0, std::memory_order_relaxed);
    counting.store(true, std::memory_order_release);
}

Memory stop_counting_memory() noexcept {
    counting.store(false, std::memory_order_release);
    return Memory{
        .peak = peak_bytes.load(std::memory_order_acquire),
        .total = total_bytes.load(std::memory_order_acquire),
        .allocations = total_allocations.load(std::memory_order_acquire),
    };
}

}  // namespace tira
