// The image blend on the host: the formula of week 17, with all cores.
#include <cstddef>

#include "tasks.hpp"

namespace w41::baseline {

namespace {
std::uint8_t blend_byte(unsigned top, unsigned alpha, unsigned bottom) {
    return static_cast<std::uint8_t>((top * alpha + bottom * (255 - alpha) + 127) / 255);
}
}  // namespace

void blend(std::span<const Rgba> top, std::span<const Rgba> bottom, std::span<Rgba> out) {
#pragma omp parallel for simd schedule(static)
    for (std::size_t i = 0; i < out.size(); ++i) {
        const Rgba t = top[i], b = bottom[i];
        out[i] = {blend_byte(t.r, t.a, b.r), blend_byte(t.g, t.a, b.g), blend_byte(t.b, t.a, b.b), blend_byte(t.a, t.a, b.a)};
    }
}

}  // namespace w41::baseline
