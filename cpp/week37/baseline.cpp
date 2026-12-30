// Week 37: the simple versions. They handle one byte or one integer at a time. Only
// parse_orders calls your functions: with it, task 8 measures the threads alone.
#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "tasks.hpp"

namespace w37::baseline {

CsvIndex csv_index(std::string_view text, bool inside_quotes, std::span<std::uint32_t> out) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < text.size(); ++i) {
        const char c = text[i];
        if (c == '"') inside_quotes = !inside_quotes;
        else if (!inside_quotes && (c == ',' || c == '\n')) out[k++] = static_cast<std::uint32_t>(i);
    }
    return {k, inside_quotes};
}

bool string_mask(std::string_view json, std::span<std::uint64_t> mask) {
    std::ranges::fill(mask, 0);
    bool inside = false, escaped = false;
    for (std::size_t i = 0; i < json.size(); ++i) {
        const char c = json[i];
        if (escaped) escaped = false;
        else if (c == '\\') escaped = true;
        else if (c == '"') inside = !inside;
        if (inside) mask[i / 64] |= std::uint64_t{1} << (i % 64);
    }
    return !inside;
}

std::optional<std::size_t> json_index(std::string_view json, std::span<std::uint32_t> out) {
    bool inside = false, escaped = false, other = false;
    std::size_t k = 0;
    for (std::size_t i = 0; i < json.size(); ++i) {
        const char c = json[i];
        const bool quote = c == '"' && !escaped;
        escaped = c == '\\' && !escaped;
        if (inside) {
            if (quote) inside = false;
            continue;
        }
        switch (c) {
            case '{': case '}': case '[': case ']': case ':': case ',':
                out[k++] = static_cast<std::uint32_t>(i);
                other = false;
                break;
            case ' ': case '\t': case '\n': case '\r':
                other = false;
                break;
            default:
                if (quote || !other) out[k++] = static_cast<std::uint32_t>(i);
                inside = quote;
                other = !quote;
        }
    }
    if (inside) return std::nullopt;
    return k;
}

bool parse_integers(std::string_view text, std::span<const Field> fields, std::span<std::uint64_t> out) {
    for (std::size_t i = 0; i < fields.size(); ++i) {
        const Field f = fields[i];
        if (f.end == f.begin || f.end - f.begin > 16) return false;
        std::uint64_t value = 0;
        for (std::uint32_t p = f.begin; p < f.end; ++p) {
            const unsigned digit = static_cast<unsigned char>(text[p]) - unsigned{'0'};
            if (digit > 9) return false;
            value = 10 * value + digit;
        }
        out[i] = value;
    }
    return true;
}

bool parse_double(std::string_view text, double& value) {
    if (text.empty()) return false;
    char small[64];
    std::string large;
    const char* p = small;
    if (text.size() < sizeof(small)) {
        std::memcpy(small, text.data(), text.size());
        small[text.size()] = '\0';
    } else {
        large.assign(text);
        p = large.c_str();
    }
    char* end = nullptr;
    value = std::strtod(p, &end);
    return end == p + text.size();
}

bool unpack(std::span<const std::uint8_t> packed, unsigned bits, std::uint32_t reference, std::span<std::uint32_t> out) {
    if (bits > 32 || packed.size() < (out.size() * bits + 7) / 8) return false;
    const std::uint64_t mask = (std::uint64_t{1} << bits) - 1;
    for (std::size_t i = 0; i < out.size(); ++i) {
        const std::size_t bit = i * bits;
        std::uint64_t word = 0;  // the 8 bytes from the first bit on, or as many as there are
        const std::size_t left = packed.size() - bit / 8;
        if (left >= 8) std::memcpy(&word, packed.data() + bit / 8, 8);
        else if (left > 0) std::memcpy(&word, packed.data() + bit / 8, left);
        out[i] = reference + static_cast<std::uint32_t>(word >> (bit % 8) & mask);
    }
    return true;
}

void prefix_sum(std::span<std::uint32_t> values, std::uint32_t start) {
    for (std::uint32_t& v : values) v = start += v;
}

std::optional<std::size_t> svb_decode(std::span<const std::uint8_t> in, std::span<std::uint32_t> out) {
    const std::size_t control_bytes = (out.size() + 3) / 4;
    if (in.size() < control_bytes) return std::nullopt;
    std::size_t at = control_bytes;
    for (std::size_t i = 0; i < out.size(); ++i) {
        const std::size_t length = (in[i / 4] >> (2 * (i % 4)) & 3) + 1u, left = in.size() - at;
        if (left < length) return std::nullopt;
        std::uint32_t word = 0;  // the next 4 bytes, or as many as there are
        if (left >= 4) std::memcpy(&word, &in[at], 4);
        else std::memcpy(&word, &in[at], left);
        out[i] = word & (0xFFFF'FFFF >> (32 - 8 * length));  // without the bytes of the next integer
        at += length;
    }
    return at;
}

bool parse_orders(std::string_view text, Orders& out) {
    constexpr std::size_t part = 16384;  // bytes: the positions of a part stay in the cache
    std::vector<std::uint32_t> ends(part);
    const auto for_each_part = [&](auto f) {
        bool inside = false;
        for (std::size_t base = 0; base < text.size(); base += part) {
            const CsvIndex r = w37::csv_index(text.substr(base, part), inside, ends);
            inside = r.inside_quotes;
            if (!f(base, std::span<const std::uint32_t>(ends.data(), r.separators))) return false;
        }
        return !inside;
    };

    // The first pass counts the fields, and the second one parses them.
    std::size_t fields = 0;
    if (!text.empty() && text.back() != '\n') return false;
    if (!for_each_part([&](std::size_t, std::span<const std::uint32_t> e) { return fields += e.size(), true; })) return false;
    if (fields % 3 != 0) return false;
    out.resize(fields / 3);
    std::size_t begin = 0, first = 0;
    return for_each_part([&](std::size_t base, std::span<const std::uint32_t> e) {
        if (!parse_fields(text, base, e, begin, first, out)) return false;
        if (!e.empty()) begin = base + e.back() + 1;
        first += e.size();
        return true;
    });
}

}  // namespace w37::baseline
