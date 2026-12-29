// Week 37: the block format of LZ4. This file is given: it is code to read and to
// play with, from the section "Copy what you have seen" of the chapter. The format:
// https://github.com/lz4/lz4/blob/dev/doc/lz4_Block_format.md
#pragma once
#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace w37 {

// Decodes one block. Returns the number of bytes in `out`, or std::nullopt if the
// block is wrong or if `out` is too small. It checks each length and each distance
// before it copies, and it copies one byte at a time where the copies can overlap.
[[nodiscard]] std::optional<std::size_t> lz4_decode(std::span<const std::uint8_t> in, std::span<std::uint8_t> out);

// The same, with wild copies: 16 bytes at a time while there is enough room after
// the copy. It is faster, and it has the same checks.
[[nodiscard]] std::optional<std::size_t> lz4_decode_wild(std::span<const std::uint8_t> in, std::span<std::uint8_t> out);

// A small encoder: it looks for the last place with the same 4 bytes.
[[nodiscard]] std::vector<std::uint8_t> lz4_encode(std::span<const std::uint8_t> in);

}  // namespace w37
