// Task 4: Zero-copy SBE/ITCH binary + ASCII price/qty parser using AVX2
// (vpmaddubsw / vpmaddwd / vpackssdw) + BMI2 (pext) in hand-scheduled .S.
#include "tasks.hpp"

#include <algorithm>

extern "C" std::size_t w52_parse_itch_batch_asm(const w52::ItchFrame* frames, w52::ParsedItch* out,
                                                std::size_t count) noexcept;

namespace w52 {

std::size_t parse_itch_batch(std::span<const ItchFrame> frames, std::span<ParsedItch> out) {
    const std::size_t n = std::min(frames.size(), out.size());
    if (n == 0) return 0;
    return w52_parse_itch_batch_asm(frames.data(), out.data(), n);
}

}  // namespace w52
