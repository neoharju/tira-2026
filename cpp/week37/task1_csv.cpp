// Task 1: the separators of a CSV text, 64 bytes at a time.
//
// block.hpp has the pieces: Block::load, equal and prefix_xor. A block gives you
// three masks (quotes, commas, newlines), and two machine words carry the answer
// from block to block: are we inside quotes, and how many positions are written.
// Now this is the loop of the baseline. Automatic vectorization is off for this
// file.
#include <bit>

#include "block.hpp"
#include "tasks.hpp"

namespace w37 {

CsvIndex csv_index(std::string_view text, bool inside_quotes, std::span<std::uint32_t> out) {
    std::size_t k = 0;
    for (std::size_t i = 0; i < text.size(); ++i) {
        const char c = text[i];
        if (c == '"') inside_quotes = !inside_quotes;
        else if (!inside_quotes && (c == ',' || c == '\n')) out[k++] = static_cast<std::uint32_t>(i);
    }
    return {k, inside_quotes};
}

}  // namespace w37
