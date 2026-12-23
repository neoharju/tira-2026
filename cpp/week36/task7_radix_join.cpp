// Task 7: a radix-partitioned hash join: both sides go to partitions that fit in the cache, and then each pair of partitions is joined. Now this is the join of the baseline: a table with linked
// lists, and one probe after the other. Automatic vectorization is off for
// this file.
#include <algorithm>
#include <bit>
#include <vector>

#include "tasks.hpp"

namespace w36 {

namespace {

// The finalizer of MurmurHash3: all bits of the key change the low bits.
std::uint64_t mix(std::uint64_t key) {
    key ^= key >> 33;
    key *= 0xFF51AFD7ED558CCDULL;
    key ^= key >> 33;
    key *= 0xC4CEB9FE1A85EC53ULL;
    return key ^ (key >> 33);
}

}  // namespace

std::size_t radix_join(std::span<const std::uint64_t> build_keys, std::span<const std::uint64_t> probe_keys,
                       std::span<std::uint32_t> probe_rows, std::span<std::uint32_t> build_rows) {
    // The rows of a bucket are a linked list: head[b] is the last build row of
    // bucket b, plus 1 (0: no row), and next[r] is the row before r in its bucket.
    const std::size_t mask = std::bit_ceil(std::max<std::size_t>(16, build_keys.size())) - 1;
    std::vector<std::uint32_t> head(mask + 1), next(build_keys.size());
    for (std::size_t r = 0; r < build_keys.size(); ++r) {
        std::uint32_t& h = head[mix(build_keys[r]) & mask];
        next[r] = h;
        h = static_cast<std::uint32_t>(r + 1);
    }

    std::size_t k = 0;
    for (std::size_t p = 0; p < probe_keys.size(); ++p) {
        for (std::uint32_t r = head[mix(probe_keys[p]) & mask]; r != 0; r = next[r - 1]) {
            if (build_keys[r - 1] == probe_keys[p]) {
                probe_rows[k] = static_cast<std::uint32_t>(p);
                build_rows[k] = r - 1;
                ++k;
                break;  // a primary key: there is no second match
            }
        }
    }
    return k;
}

}  // namespace w36
