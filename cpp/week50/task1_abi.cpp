#include <algorithm>
#include <cstddef>
#include <cstdint>

#include "tasks.hpp"

extern "C" {
std::uint64_t w50_abi_mix(const std::uint64_t* a, const std::uint64_t* b, std::size_t n,
                          std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                          std::uint64_t seed);

std::uint64_t w50_abi_canary_call(const std::uint64_t* a, const std::uint64_t* b, std::size_t n,
                                  std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                                  std::uint64_t seed, std::uint64_t* canary_ok);
}

namespace w50 {

std::uint64_t abi_mix(std::span<const std::uint64_t> a, std::span<const std::uint64_t> b,
                      std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                      std::uint64_t seed) {
    const std::size_t n = std::min(a.size(), b.size());
    return w50_abi_mix(a.data(), b.data(), n, scale, bias, mask, seed);
}

bool abi_verify_callee_saved(std::span<const std::uint64_t> a, std::span<const std::uint64_t> b,
                             std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                             std::uint64_t seed, std::uint64_t& result_out) {
    const std::size_t n = std::min(a.size(), b.size());
    std::uint64_t ok = 0;
    result_out = w50_abi_canary_call(a.data(), b.data(), n, scale, bias, mask, seed, &ok);
    return ok == 1;
}

}  // namespace w50
