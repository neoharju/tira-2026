#include <algorithm>
#include <cstddef>

#include "asm_bench.hpp"
#include "tasks.hpp"

extern "C" {
void w50_unpack_q4_avx2(const w50::Q4Block* blocks, std::size_t nblocks, float* out);
void w50_unpack_q4_avx512(const w50::Q4Block* blocks, std::size_t nblocks, float* out);
}

namespace w50 {

void unpack_q4_blocks_avx2(std::span<const Q4Block> blocks, std::span<float> out) {
    const std::size_t nblocks = std::min(blocks.size(), out.size() / 32);
    w50_unpack_q4_avx2(blocks.data(), nblocks, out.data());
}

void unpack_q4_blocks(std::span<const Q4Block> blocks, std::span<float> out) {
    const std::size_t nblocks = std::min(blocks.size(), out.size() / 32);
    if (tira::asm_util::has_avx512f()) {
        w50_unpack_q4_avx512(blocks.data(), nblocks, out.data());
    } else {
        w50_unpack_q4_avx2(blocks.data(), nblocks, out.data());
    }
}

bool has_unpack_avx512_symbol() noexcept {
    // Prevents dead-stripping so objdump -d -M intel always finds vpternlogd.
    auto* volatile fn = &w50_unpack_q4_avx512;
    return fn != nullptr;
}

}  // namespace w50
