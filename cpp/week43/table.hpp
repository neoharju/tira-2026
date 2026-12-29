// The hash table of the tasks 6 and 7. Your solution doesn't change this file.
//
// The table is an array of slots. A slot has a key in its upper 32 bits and a value in its lower 32 bits, or it's empty.
// Four neighbouring slots are a bucket: bucket b has the slots 4 * b to 4 * b + 3. This is 32 bytes, so a bucket is one
// sector of the memory. The number of buckets is a power of two.
//
// Each key has a path through the table. It begins with the bucket first_bucket(key, buckets), and next_bucket() gives the
// bucket after it. In a bucket, the path goes through the slots from left to right. A new pair goes to the first empty
// slot of its path, and no pair is ever removed. This means that a search can stop at the first empty slot.
#pragma once
#include <cstddef>
#include <cstdint>

#ifdef __CUDACC__
#define W43_BOTH __host__ __device__
#else
#define W43_BOTH
#endif

namespace w43 {

using Slot = std::uint64_t;
inline constexpr Slot empty = ~Slot{0};
inline constexpr std::size_t bucket_size = 4;

[[nodiscard]] W43_BOTH constexpr Slot make_slot(std::uint32_t key, std::uint32_t value) { return Slot{key} << 32 | value; }
[[nodiscard]] W43_BOTH constexpr std::uint32_t key_of(Slot slot) { return static_cast<std::uint32_t>(slot >> 32); }
[[nodiscard]] W43_BOTH constexpr std::uint32_t value_of(Slot slot) { return static_cast<std::uint32_t>(slot); }

// The end of MurmurHash3 for 32 bits. Each bit of the key changes each bit of the result with a probability of about 1/2.
[[nodiscard]] W43_BOTH constexpr std::uint32_t mix(std::uint32_t x) {
    x ^= x >> 16;
    x *= 0x85ebca6bu;
    x ^= x >> 13;
    x *= 0xc2b2ae35u;
    x ^= x >> 16;
    return x;
}

[[nodiscard]] W43_BOTH constexpr std::size_t first_bucket(std::uint32_t key, std::size_t buckets) { return mix(key) & (buckets - 1); }

// The path jumps by the same number of buckets each time, and this number is different for each key. It's odd, so the path
// visits all buckets before it comes back to the first one.
[[nodiscard]] W43_BOTH constexpr std::size_t next_bucket(std::size_t bucket, std::uint32_t key, std::size_t buckets) {
    return (bucket + (mix(key ^ 0x9e3779b9u) | 1)) & (buckets - 1);
}

}  // namespace w43
