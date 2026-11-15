// Simple versions of the week 34 tasks: one value at a time. This file is
// compiled without automatic vectorization (see CMakeLists.txt).
#include <array>
#include <bit>
#include <limits>

#include "tasks.hpp"

namespace w34::baseline {

// With -march=x86-64-v3, std::popcount is the instruction popcnt.
std::uint64_t count_bits(std::span<const std::uint64_t> words) {
    std::uint64_t count = 0;
    for (const std::uint64_t w : words) count += static_cast<std::uint64_t>(std::popcount(w));
    return count;
}

namespace {
// The value of each character as a hexadecimal digit, or -1.
constexpr std::array<std::int8_t, 256> hex_value = [] {
    std::array<std::int8_t, 256> t{};
    for (auto& v : t) v = -1;
    for (int c = '0'; c <= '9'; ++c) t[static_cast<std::size_t>(c)] = static_cast<std::int8_t>(c - '0');
    for (int c = 'a'; c <= 'f'; ++c) t[static_cast<std::size_t>(c)] = static_cast<std::int8_t>(c - 'a' + 10);
    for (int c = 'A'; c <= 'F'; ++c) t[static_cast<std::size_t>(c)] = static_cast<std::int8_t>(c - 'A' + 10);
    return t;
}();
}  // namespace

bool hex_decode(std::string_view hex, std::span<std::uint8_t> out) {
    if (hex.size() != 2 * out.size()) return false;
    int bad = 0;
    for (std::size_t i = 0; i < out.size(); ++i) {
        const int high = hex_value[static_cast<unsigned char>(hex[2 * i])];
        const int low = hex_value[static_cast<unsigned char>(hex[2 * i + 1])];
        bad |= high | low;  // negative if one of them is -1
        out[i] = static_cast<std::uint8_t>((static_cast<unsigned>(high) << 4) | static_cast<unsigned>(low));
    }
    return bad >= 0;
}

// No branch on the values (week 33): always write, and move forward only for a value that stays.
std::size_t filter(std::span<const std::int32_t> in, std::int32_t first, std::int32_t last, std::span<std::int32_t> out) {
    std::size_t k = 0;
    for (const std::int32_t v : in) {
        out[k] = v;
        k += static_cast<std::size_t>((v >= first) & (v < last));
    }
    return k;
}

void expand(std::span<const std::int32_t> values, std::span<const std::uint8_t> valid, std::int32_t null,
            std::span<std::int32_t> out) {
    std::size_t next = 0;
    for (std::size_t i = 0; i < out.size(); ++i) {
        if ((valid[i / 8] >> (i % 8) & 1) != 0) {
            out[i] = values[next++];
        } else {
            out[i] = null;
        }
    }
}

bool decode(std::span<const std::uint32_t> codes, std::span<const float> quantity, std::span<const float> price,
            std::span<float> out) {
    for (std::size_t i = 0; i < codes.size(); ++i) {
        if (codes[i] >= price.size()) return false;
        out[i] = price[codes[i]] * quantity[i];
    }
    return true;
}

std::int64_t query(std::span<const Order> orders, std::int32_t first_day, std::int32_t last_day, std::int32_t max_quantity) {
    std::int64_t total = 0;
    for (const Order& o : orders) {
        if (o.day >= first_day && o.day < last_day && o.quantity < max_quantity) total += o.amount;
    }
    return total;
}

MinMax min_max(std::span<const float> x) {
    MinMax r{std::numeric_limits<float>::infinity(), -std::numeric_limits<float>::infinity()};
    for (const float v : x) {
        r.min = v < r.min ? v : r.min;
        r.max = v > r.max ? v : r.max;
    }
    return r;
}

}  // namespace w34::baseline
