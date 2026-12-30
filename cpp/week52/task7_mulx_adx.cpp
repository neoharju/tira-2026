// Task 7: Runtime-guarded dispatcher to the BMI2/ADX dual-carry-chain 256-bit MAC kernel.
#include "tasks.hpp"

#include <algorithm>

extern "C" void w52_mac_u128_adx_asm(const w52::U128* a, const w52::U128* b, std::size_t n,
                                     std::uint64_t out[4]) noexcept;

namespace w52 {

U256 mac_u128_to_u256(std::span<const U128> a, std::span<const U128> b) {
    const std::size_t n = std::min(a.size(), b.size());
    if (n == 0) return U256{};
    if (tira::asm_util::has_adx()) {
        U256 out{};
        w52_mac_u128_adx_asm(a.data(), b.data(), n, out.w.data());
        return out;
    }
    return baseline::mac_u128_to_u256(a.first(n), b.first(n));
}

}  // namespace w52
