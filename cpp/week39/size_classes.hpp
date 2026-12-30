// Week 39: the size classes of the heaps in tasks 2 and 3. A request gets a
// block of the smallest class that is large enough.
//
//   16  32  48  64  80  96  112  128        in steps of 16, and then
//   160 192 224 256  320 384 448 512  ...   four classes for each doubling,
//   up to 16384.
//
// So a block is at most 25 % larger than its request (and at most 15 bytes
// larger, below 128 bytes). Larger requests go directly to the system.
#pragma once
#include <array>
#include <cstddef>
#include <cstdint>

namespace w39 {

inline constexpr std::size_t max_small = 16384;  // the largest class
inline constexpr std::size_t class_count = 36;

inline constexpr std::array<std::uint32_t, class_count> class_bytes = [] {
    std::array<std::uint32_t, class_count> c{};
    std::size_t k = 0;
    for (std::uint32_t b = 16; b <= 128; b += 16) c[k++] = b;
    for (std::uint32_t base = 128; base < max_small; base *= 2)
        for (std::uint32_t step = 1; step <= 4; ++step) c[k++] = base + base / 4 * step;
    return c;
}();
static_assert(class_bytes.back() == max_small);

namespace detail {
// For each request, in steps of 16 bytes, the number of its class.
inline constexpr std::array<std::uint8_t, max_small / 16 + 1> class_table = [] {
    std::array<std::uint8_t, max_small / 16 + 1> t{};
    std::uint8_t c = 0;
    for (std::size_t i = 0; i < t.size(); ++i) {
        while (class_bytes[c] < i * 16) ++c;
        t[i] = c;
    }
    return t;
}();
}  // namespace detail

// The number of the class for a request of `bytes` bytes, at most max_small.
[[nodiscard]] constexpr std::size_t class_of(std::size_t bytes) { return detail::class_table[(bytes + 15) / 16]; }

}  // namespace w39
