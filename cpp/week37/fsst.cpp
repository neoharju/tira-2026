#include "fsst.hpp"

#include <algorithm>
#include <cstring>
#include <map>

namespace w37 {

namespace {

// The first `length` bytes of a word with 8 bytes.
std::uint64_t first_bytes(std::uint64_t word, unsigned length) { return length >= 8 ? word : word & ((std::uint64_t{1} << (8 * length)) - 1); }

std::uint64_t load(std::string_view text) {
    std::uint64_t word = 0;
    std::memcpy(&word, text.data(), std::min<std::size_t>(text.size(), 8));
    return word;
}

}  // namespace

SymbolTable::SymbolTable(std::span<const std::string_view> sample) {
    // Each round encodes the sample with the table of the round before. It counts how often each symbol
    // occurs, and how often each pair of neighbours. A good pair becomes one longer symbol. The table
    // begins empty, so in the first round all symbols are single letters. After 5 rounds, a symbol can
    // have 8 letters.
    constexpr unsigned letter = 256;  // the number letter + b is the single byte b
    std::vector<std::uint32_t> single(512), pair(512 * 512);
    for (int round = 0; round < 5; ++round) {
        std::ranges::fill(single, 0);
        std::ranges::fill(pair, 0);
        for (std::string_view text : sample) {
            std::optional<unsigned> last;
            while (!text.empty()) {
                const auto s = longest(text);
                const unsigned now = s ? *s : letter + static_cast<unsigned char>(text[0]);
                ++single[now];
                if (last) ++pair[*last * 512 + now];
                last = now;
                text.remove_prefix(s ? length_[*s] : 1);
            }
        }
        const auto symbol = [&](unsigned s) { return s < letter ? Symbol{bytes_[s], length_[s]} : Symbol{s - letter, 1}; };

        // The gain of a symbol: how many bytes of the sample it covers. A letter without a symbol costs two
        // bytes, so a frequent single letter is worth more than its length says.
        std::map<Symbol, std::uint64_t> gain;
        for (unsigned a = 0; a < 512; ++a) {
            if (single[a] == 0) continue;
            const Symbol x = symbol(a);
            gain[x] += std::uint64_t{single[a]} * (x.length == 1 ? 8 : x.length);
            for (unsigned b = 0; b < 512; ++b) {
                if (pair[a * 512 + b] == 0 || x.length == 8) continue;
                const Symbol y = symbol(b);
                const unsigned length = std::min(8u, x.length + y.length);
                gain[{first_bytes(x.bytes | y.bytes << (8 * x.length), length), length}] += std::uint64_t{pair[a * 512 + b]} * length;
            }
        }
        std::vector<std::pair<std::uint64_t, Symbol>> best;
        for (const auto& [s, g] : gain) best.emplace_back(g, s);
        const std::size_t keep = std::min<std::size_t>(best.size(), escape);
        std::ranges::partial_sort(best, best.begin() + static_cast<std::ptrdiff_t>(keep), std::greater{});
        std::vector<Symbol> symbols;
        for (std::size_t i = 0; i < keep; ++i) symbols.push_back(best[i].second);
        set(symbols);
    }
}

void SymbolTable::set(std::span<const Symbol> symbols) {
    count_ = symbols.size();
    for (auto& list : by_first_) list.clear();
    for (std::size_t c = 0; c < count_; ++c) {
        bytes_[c] = symbols[c].bytes;
        length_[c] = static_cast<std::uint8_t>(symbols[c].length);
        by_first_[symbols[c].bytes & 0xFF].push_back(static_cast<std::uint8_t>(c));
    }
    for (auto& list : by_first_) std::ranges::stable_sort(list, std::greater{}, [&](std::uint8_t c) { return length_[c]; });
}

std::optional<unsigned> SymbolTable::longest(std::string_view text) const {
    const std::uint64_t word = load(text);
    for (const std::uint8_t c : by_first_[static_cast<unsigned char>(text[0])])
        if (length_[c] <= text.size() && first_bytes(word, length_[c]) == bytes_[c]) return c;
    return std::nullopt;
}

void SymbolTable::encode(std::string_view text, std::vector<std::uint8_t>& out) const {
    while (!text.empty()) {
        if (const auto s = longest(text)) {
            out.push_back(static_cast<std::uint8_t>(*s));
            text.remove_prefix(length_[*s]);
        } else {
            out.push_back(escape);
            out.push_back(static_cast<std::uint8_t>(text[0]));
            text.remove_prefix(1);
        }
    }
}

std::optional<std::size_t> SymbolTable::decode(std::span<const std::uint8_t> code, std::span<char> out) const {
    std::size_t o = 0;
    for (std::size_t i = 0; i < code.size(); ++i) {
        if (out.size() - o < 8) return std::nullopt;
        const std::uint8_t c = code[i];
        if (c != escape) {
            if (c >= count_) return std::nullopt;
            std::memcpy(&out[o], &bytes_[c], 8);  // always 8 bytes: the next symbol writes over the wrong ones
            o += length_[c];
        } else {
            if (++i == code.size()) return std::nullopt;
            out[o++] = static_cast<char>(code[i]);
        }
    }
    return o;
}

}  // namespace w37
