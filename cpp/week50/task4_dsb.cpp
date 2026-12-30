#include <cstddef>
#include <cstdint>

#include "tasks.hpp"

extern "C" {
std::uint64_t w50_dsb_bad(const std::uint32_t* data, std::size_t n);
std::uint64_t w50_dsb_good(const std::uint32_t* data, std::size_t n);
}

namespace w50 {

std::uint64_t dsb_misaligned(std::span<const std::uint32_t> data) {
    return w50_dsb_bad(data.data(), data.size());
}

std::uint64_t dsb_aligned(std::span<const std::uint32_t> data) {
    return w50_dsb_good(data.data(), data.size());
}

}  // namespace w50
