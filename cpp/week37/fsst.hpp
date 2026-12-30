// Week 37: short strings that stay compressed, one by one. This file is given: it
// is code to read and to play with, from the bonus section of the chapter. The
// method is FSST (Boncz, Neumann and Leis, 2020), in its simplest form.
#pragma once
#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <string_view>
#include <vector>

namespace w37 {

// Up to 255 symbols of 1 to 8 bytes. A code byte c < 255 stands for symbol c, and
// the code byte 255 says that the next byte is a letter without a symbol.
class SymbolTable {
public:
    static constexpr std::uint8_t escape = 255;

    // Looks for good symbols in a sample of the strings.
    explicit SymbolTable(std::span<const std::string_view> sample);

    // Appends the code of `text` to `out`: at each place, the longest symbol that
    // fits. The same text always gets the same code.
    void encode(std::string_view text, std::vector<std::uint8_t>& out) const;

    // Decodes one string. `out` must have room for the text and for 8 bytes more.
    // Returns the length of the text, or std::nullopt if the code is wrong or if
    // `out` is too small.
    [[nodiscard]] std::optional<std::size_t> decode(std::span<const std::uint8_t> code, std::span<char> out) const;

    [[nodiscard]] std::size_t size() const { return count_; }
    [[nodiscard]] std::string_view symbol(std::size_t c) const { return {reinterpret_cast<const char*>(&bytes_[c]), length_[c]}; }

private:
    struct Symbol {
        std::uint64_t bytes = 0;  // the first letter is the lowest byte
        unsigned length = 0;
        friend auto operator<=>(const Symbol&, const Symbol&) = default;
    };
    void set(std::span<const Symbol> symbols);
    // The longest symbol at the beginning of `text`, or std::nullopt.
    std::optional<unsigned> longest(std::string_view text) const;

    std::size_t count_ = 0;
    std::array<std::uint64_t, 256> bytes_{};
    std::array<std::uint8_t, 256> length_{};
    std::array<std::vector<std::uint8_t>, 256> by_first_{};  // the symbols that begin with a letter, the longest first
};

}  // namespace w37
