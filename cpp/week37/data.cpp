#include "data.hpp"

#include <algorithm>
#include <charconv>
#include <string_view>

namespace w37 {

namespace {

constexpr std::string_view words[] = {"box",   "please", "ring",  "the",    "bell",   "twice",  "leave",  "it",     "with", "my",
                                      "neighbour", "third", "floor", "gift", "wrap", "blue",  "large", "small", "fragile", "door",
                                      "code",  "before", "noon",  "after",  "Friday", "two",    "cat",    "garden", "thanks", "no"};
constexpr std::string_view names[] = {"Aino", "Ville", "Zeynep", "Linh", "Chidi", "Mei", "Jos\u00e9", "Zo\u00eb", "S\u00f8ren", "\u00c5sa",
                                      "\u6771\u4eac", "\u041e\u043b\u044f", "\U0001F41F"};
constexpr std::string_view escapes[] = {"\\\"", "\\\\", "\\n", "\\u00e4", "\\\\\\\"", "\\t"};

void append_number(std::string& s, std::uint64_t x) {
    char buffer[24];
    const auto r = std::to_chars(buffer, buffer + sizeof buffer, x);
    s.append(buffer, r.ptr);
}

// A price such as 19.99.
void append_price(std::string& s, std::uint64_t cents) {
    append_number(s, cents / 100);
    s += '.';
    s += static_cast<char>('0' + cents / 10 % 10);
    s += static_cast<char>('0' + cents % 10);
}

// A number with exactly `digits` digits, without a zero in front.
std::uint64_t with_digits(Random& rng, unsigned digits) {
    std::uint64_t low = 1;
    for (unsigned d = 1; d < digits; ++d) low *= 10;
    return low + rng.below(9 * low);
}

}  // namespace

std::string make_orders(std::size_t rows, std::uint64_t seed) {
    Random rng(seed);
    std::string s;
    s.reserve(rows * 72);
    for (std::size_t r = 0; r < rows; ++r) {
        append_number(s, with_digits(rng, 5 + static_cast<unsigned>(rng.below(4))));
        s += ",\"";
        const std::uint64_t n = 3 + rng.below(9);
        for (std::uint64_t w = 0; w < n; ++w) {
            if (w > 0) s += ' ';
            s += words[rng.below(std::size(words))];
            const std::uint64_t kind = rng.below(48);
            if (kind < 4) s += ',';
            if (kind == 4) s += '\n';
            if (kind == 5) s += "\"\"";  // a quote inside a note
        }
        s += "\",";
        append_price(s, 100 + rng.below(99'900));
        s += '\n';
    }
    return s;
}

std::string make_json(std::size_t objects, std::uint64_t seed) {
    Random rng(seed);
    std::string s = "[";
    s.reserve(objects * 200 + 16);
    for (std::size_t i = 0; i < objects; ++i) {
        s += i == 0 ? "\n  {\"id\": " : ",\n  {\"id\": ";
        append_number(s, with_digits(rng, 5 + static_cast<unsigned>(rng.below(4))));
        s += ", \"name\": \"";
        s += names[rng.below(std::size(names))];
        s += "\",\n   \"note\": \"";
        const std::uint64_t n = 3 + rng.below(9);
        for (std::uint64_t w = 0; w < n; ++w) {
            if (w > 0) s += ' ';
            s += words[rng.below(std::size(words))];
            if (rng.below(16) == 0) s += escapes[rng.below(std::size(escapes))];
            if (rng.below(16) == 0) s += ',';
        }
        s += "\",\n   \"price\": ";
        append_price(s, 100 + rng.below(99'900));
        s += ", \"paid\": ";
        const std::uint64_t paid = rng.below(8);
        s += paid == 0 ? "null" : paid < 5 ? "true" : "false";
        s += ", \"items\": [";
        const std::uint64_t items = rng.below(5);
        for (std::uint64_t k = 0; k < items; ++k) {
            if (k > 0) s += ',';
            append_number(s, rng.below(1000));
        }
        s += "]}";
    }
    s += "\n]\n";
    return s;
}

Column make_integers(std::size_t n, std::uint64_t seed) {
    Random rng(seed);
    Column c;
    c.text.reserve(n * 7);
    c.fields.reserve(n);
    for (std::size_t i = 0; i < n; ++i) {
        const unsigned digits = 1 + static_cast<unsigned>(rng.below(8)) + (rng.below(64) == 0 ? 8 : 0);
        const auto begin = static_cast<std::uint32_t>(c.text.size());
        append_number(c.text, with_digits(rng, digits));
        c.fields.push_back({begin, static_cast<std::uint32_t>(c.text.size())});
        c.text += '\n';
    }
    return c;
}

Column make_doubles(std::size_t n, std::uint64_t seed) {
    Random rng(seed);
    Column c;
    c.text.reserve(n * 20);
    c.fields.reserve(n);
    for (std::size_t i = 0; i < n; ++i) {
        const auto begin = static_cast<std::uint32_t>(c.text.size());
        std::string digits = std::to_string(with_digits(rng, 17));
        digits.insert(1 + rng.below(3), 1, '.');
        c.text += digits;
        c.fields.push_back({begin, static_cast<std::uint32_t>(c.text.size())});
        c.text += '\n';
    }
    return c;
}

std::vector<std::uint32_t> make_increasing(std::size_t n, unsigned bits, std::uint64_t seed) {
    Random rng(seed);
    std::vector<std::uint32_t> v(n);
    std::uint32_t x = 0;
    for (auto& y : v) y = x += static_cast<std::uint32_t>(rng.below(std::uint64_t{1} << bits));
    return v;
}

std::vector<std::uint8_t> pack(std::span<const std::uint32_t> values, unsigned bits) {
    std::vector<std::uint8_t> out((values.size() * bits + 7) / 8);
    std::size_t at = 0;  // the number of the next bit
    for (const std::uint32_t v : values)
        for (unsigned b = 0; b < bits; ++b, ++at)
            if (v >> b & 1) out[at / 8] = static_cast<std::uint8_t>(out[at / 8] | 1u << (at % 8));
    return out;
}

std::vector<std::uint8_t> svb_encode(std::span<const std::uint32_t> values) {
    std::vector<std::uint8_t> out((values.size() + 3) / 4);
    for (std::size_t i = 0; i < values.size(); ++i) {
        const std::uint32_t v = values[i];
        const unsigned length = v < 1u << 8 ? 1 : v < 1u << 16 ? 2 : v < 1u << 24 ? 3 : 4;
        out[i / 4] = static_cast<std::uint8_t>(out[i / 4] | (length - 1) << (2 * (i % 4)));
        for (unsigned b = 0; b < length; ++b) out.push_back(static_cast<std::uint8_t>(v >> (8 * b)));
    }
    return out;
}

}  // namespace w37
