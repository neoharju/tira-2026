// Week 37: the powers of five for task 5. This file is given (you do not need to
// change it).
//
// powers_of_five[q - smallest_power] holds the first 128 bits of 5^q, for q from
// -342 to 308. The compiler computes the table with exact integers of 1280 bits,
// so it is a part of the program, and nothing can go wrong at the start.
#pragma once
#include <array>
#include <bit>
#include <cstddef>
#include <cstdint>

namespace w37 {

inline constexpr int smallest_power = -342, largest_power = 308;

// 5^q = (high * 2^64 + low) * 2^e for some whole number e, and the highest bit of
// `high` is 1. For 0 <= q <= 55 this is exact. For the other q, the bits after
// the first 128 are cut off. For -27 <= q <= -1, 1 is added after the cut: the
// entry is then a little too large, and not a little too small (task 5 needs
// that for the numbers that are exactly in the middle between two doubles).
struct Power {
    std::uint64_t high, low;
};

namespace detail {

// A positive integer below 2^1280, the lowest 32 bits first.
struct Large {
    std::array<std::uint32_t, 40> limb{};
    int used = 1;  // limb[used - 1] is the last limb that is not 0

    constexpr void times5() {
        std::uint64_t carry = 0;
        for (int i = 0; i < used; ++i) {
            carry += std::uint64_t{limb[static_cast<std::size_t>(i)]} * 5;
            limb[static_cast<std::size_t>(i)] = static_cast<std::uint32_t>(carry);
            carry >>= 32;
        }
        if (carry != 0) limb[static_cast<std::size_t>(used++)] = static_cast<std::uint32_t>(carry);
    }
    // Divides by 5 and drops the rest. floor(floor(x / 5) / 5) = floor(x / 25):
    // many divisions one after another lose nothing.
    constexpr void divide5() {
        std::uint64_t rest = 0;
        for (int i = used; i-- > 0;) {
            rest = rest << 32 | limb[static_cast<std::size_t>(i)];
            limb[static_cast<std::size_t>(i)] = static_cast<std::uint32_t>(rest / 5);
            rest %= 5;
        }
        if (limb[static_cast<std::size_t>(used - 1)] == 0) --used;
    }
    constexpr std::uint64_t word(int bit) const {  // the 64 bits from `bit` on (bit can be negative: zeros come in)
        std::uint64_t x = 0;
        for (int k = 2; k >= 0; --k) {
            const int i = (bit + 1280) / 32 - 40 + k, shift = (bit + 1280) % 32;
            const std::uint64_t part = i >= 0 && i < 40 ? limb[static_cast<std::size_t>(i)] : 0;
            const int left = 32 * k - shift;
            x |= left >= 0 ? (left < 64 ? part << left : 0) : part >> -left;
        }
        return x;
    }
    constexpr Power first128() const {
        const int bits = 32 * used - std::countl_zero(limb[static_cast<std::size_t>(used - 1)]);
        return {word(bits - 64), word(bits - 128)};
    }
};

constexpr std::array<Power, largest_power - smallest_power + 1> make_powers() {
    std::array<Power, largest_power - smallest_power + 1> t{};
    Large x;
    x.limb[0] = 1;
    for (int q = 0; q <= largest_power; ++q, x.times5()) t[static_cast<std::size_t>(q - smallest_power)] = x.first128();

    Large y;  // 2^1279 / 5^n
    y.limb[39] = 0x8000'0000u;
    y.used = 40;
    for (int q = -1; q >= smallest_power; --q) {
        y.divide5();
        Power p = y.first128();
        if (q >= -27) p = {p.high + (p.low == ~std::uint64_t{0}), p.low + 1};
        t[static_cast<std::size_t>(q - smallest_power)] = p;
    }
    return t;
}

}  // namespace detail

inline constexpr std::array<Power, largest_power - smallest_power + 1> powers_of_five = detail::make_powers();

}  // namespace w37
