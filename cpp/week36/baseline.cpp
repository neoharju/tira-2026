// Simple versions of the week 36 tasks.
#include <algorithm>
#include <array>
#include <bit>
#include <utility>

#include "baseline.hpp"
#include "tasks.hpp"

namespace w36::baseline {

std::size_t select_range(std::span<const std::int32_t> col, std::int32_t lo, std::int32_t hi, std::span<std::uint16_t> sel) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < col.size(); ++i)
        if (col[i] >= lo && col[i] < hi) sel[k++] = static_cast<std::uint16_t>(i);
    return k;
}

std::size_t refine_range(std::span<const std::int32_t> col, std::span<const std::uint16_t> in, std::int32_t lo, std::int32_t hi,
                         std::span<std::uint16_t> out) {
    std::size_t k = 0;
    for (const std::uint16_t row : in)
        if (col[row] >= lo && col[row] < hi) out[k++] = row;
    return k;
}

bool add_checked(std::span<const std::int32_t> a, std::span<const std::uint8_t> a_valid, std::span<const std::int32_t> b,
                 std::span<const std::uint8_t> b_valid, std::span<std::int32_t> out, std::span<std::uint8_t> out_valid) {
    std::ranges::fill(out_valid, 0);
    for (std::size_t i = 0; i < a.size(); ++i) {
        if (is_valid(a_valid, i) && is_valid(b_valid, i)) {
            if (__builtin_add_overflow(a[i], b[i], &out[i])) return false;
            out_valid[i / 8] = static_cast<std::uint8_t>(out_valid[i / 8] | 1u << (i % 8));
        }
    }
    return true;
}

std::vector<Group2> group_by2(std::span<const std::int32_t> a, std::span<const std::int32_t> b, std::span<const std::int32_t> v) {
    GroupTable table;  // std::unordered_map
    std::vector<std::int64_t> count, sum;
    std::array<std::uint64_t, batch_size> keys{};
    std::array<std::uint32_t, batch_size> ids{};
    for (std::size_t start = 0; start < a.size(); start += batch_size) {
        const std::size_t len = std::min(batch_size, a.size() - start);
        for (std::size_t i = 0; i < len; ++i)
            keys[i] = std::uint64_t{static_cast<std::uint32_t>(a[start + i])} << 32 | static_cast<std::uint32_t>(b[start + i]);
        table.find_or_insert(std::span(keys).first(len), std::span(ids).first(len));
        count.resize(table.size());
        sum.resize(table.size());
        for (std::size_t i = 0; i < len; ++i) {
            count[ids[i]] += 1;
            sum[ids[i]] += v[start + i];
        }
    }
    std::vector<Group2> groups(table.size());
    for (std::size_t g = 0; g < groups.size(); ++g) {
        const std::uint64_t key = table.key(static_cast<std::uint32_t>(g));
        groups[g] = {static_cast<std::int32_t>(key >> 32), static_cast<std::int32_t>(key & 0xFFFF'FFFF), count[g], sum[g]};
    }
    std::ranges::sort(groups, [](const Group2& x, const Group2& y) { return std::pair(x.a, x.b) < std::pair(y.a, y.b); });
    return groups;
}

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

std::size_t hash_join(std::span<const std::uint64_t> build_keys, std::span<const std::uint64_t> probe_keys,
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

std::vector<Group> group_by(std::span<const std::uint64_t> keys, std::span<const std::int32_t> values, std::span<const std::int32_t> f,
                            std::int32_t lo, std::int32_t hi) {
    w36::GroupTable table;  // your table of task 4, not the one of baseline.hpp
    std::vector<std::int64_t> count, sum;
    std::array<std::uint16_t, batch_size> sel{};
    std::array<std::uint64_t, batch_size> batch_keys{};
    std::array<std::uint32_t, batch_size> ids{};
    for (std::size_t start = 0; start < keys.size(); start += batch_size) {
        const std::size_t len = std::min(batch_size, keys.size() - start);
        // The filter without a branch (task 1).
        std::size_t n = 0;
        for (std::size_t i = 0; i < len; ++i) {
            sel[n] = static_cast<std::uint16_t>(i);
            const std::int32_t v = f[start + i];
            n += (v >= lo) & (v < hi);
        }
        for (std::size_t j = 0; j < n; ++j) batch_keys[j] = keys[start + sel[j]];
        table.find_or_insert(std::span(batch_keys).first(n), std::span(ids).first(n));
        count.resize(table.size());
        sum.resize(table.size());
        for (std::size_t j = 0; j < n; ++j) {
            count[ids[j]] += 1;
            sum[ids[j]] += values[start + sel[j]];
        }
    }
    std::vector<Group> groups(table.size());
    for (std::size_t g = 0; g < groups.size(); ++g) groups[g] = {table.key(static_cast<std::uint32_t>(g)), count[g], sum[g]};
    return groups;
}

}  // namespace w36::baseline
