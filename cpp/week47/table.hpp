// Week 47: a few functions for hash tables, as in week 43 (you don't need to change this file).
#pragma once
#include <cstdint>

#ifdef __CUDACC__
#define W47_BOTH __host__ __device__
#else
#define W47_BOTH
#endif

namespace w47 {

inline constexpr std::uint32_t no_key = 0xffffffff;  // no row has this key, so it can stand for an empty slot

// The end of MurmurHash3 for 32 bits. Each bit of the key changes each bit of the result with a probability of about 1/2.
[[nodiscard]] W47_BOTH constexpr std::uint32_t mix(std::uint32_t x) {
    x ^= x >> 16;
    x *= 0x85ebca6bu;
    x ^= x >> 13;
    x *= 0xc2b2ae35u;
    x ^= x >> 16;
    return x;
}

// The way back: unmix(mix(x)) is x. So we can store mix(x) instead of x, and we don't lose anything.
[[nodiscard]] W47_BOTH constexpr std::uint32_t unmix(std::uint32_t x) {
    x ^= x >> 16;
    x *= 0x7ed1b41du;
    x ^= x >> 13 ^ x >> 26;
    x *= 0xa5cb9243u;
    x ^= x >> 16;
    return x;
}

static_assert(unmix(mix(0)) == 0 && unmix(mix(1)) == 1 && unmix(mix(0x12345678)) == 0x12345678 && unmix(mix(0xfffffffe)) == 0xfffffffe);

}  // namespace w47
