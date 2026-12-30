#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

#include "asm_bench.hpp"
#include "tasks.hpp"

static_assert(sizeof(w51::BlockQ4) == 20, "BlockQ4 ABI layout mismatch");
static_assert(offsetof(w51::BlockQ4, qs) == 4, "BlockQ4::qs offset mismatch");
static_assert(sizeof(w51::BlockQ8) == 48, "BlockQ8 ABI layout mismatch");
static_assert(offsetof(w51::BlockQ8, sum_q) == 4, "BlockQ8::sum_q offset mismatch");
static_assert(offsetof(w51::BlockQ8, qs) == 8, "BlockQ8::qs offset mismatch");

extern "C" {
float w51_q4_dot_avx2(const w51::BlockQ4* w, const w51::BlockQ8* x, std::size_t nb);
void w51_q4_gemv4_avx2(const w51::BlockQ4* w0, const w51::BlockQ4* w1,
                       const w51::BlockQ4* w2, const w51::BlockQ4* w3,
                       const w51::BlockQ8* x, std::size_t nb, float* out4);
float w51_q4_dot_vnni(const w51::BlockQ4* w, const w51::BlockQ8* x, std::size_t nb);
}

namespace w51 {

void quantize_q4_row(std::span<const float> src, std::span<BlockQ4> dst) {
    const std::size_t nb = std::min(src.size() / 32, dst.size());
    for (std::size_t b = 0; b < nb; ++b) {
        const float* blk = src.data() + b * 32;
        float amax = 0.0f;
        for (int i = 0; i < 32; ++i) amax = std::max(amax, std::fabs(blk[i]));
        const float d = amax / 7.0f;
        const float id = d > 0.0f ? (1.0f / d) : 0.0f;
        dst[b].scale = d;
        for (int i = 0; i < 16; ++i) {
            const int q0 = std::clamp(static_cast<int>(std::lround(blk[i] * id)) + 8, 0, 15);
            const int q1 = std::clamp(static_cast<int>(std::lround(blk[i + 16] * id)) + 8, 0, 15);
            dst[b].qs[i] = static_cast<std::uint8_t>(q0 | (q1 << 4));
        }
    }
}

void quantize_q8_row(std::span<const float> src, std::span<BlockQ8> dst) {
    const std::size_t nb = std::min(src.size() / 32, dst.size());
    for (std::size_t b = 0; b < nb; ++b) {
        const float* blk = src.data() + b * 32;
        float amax = 0.0f;
        for (int i = 0; i < 32; ++i) amax = std::max(amax, std::fabs(blk[i]));
        const float d = amax / 127.0f;
        const float id = d > 0.0f ? (1.0f / d) : 0.0f;
        dst[b].scale = d;
        std::int32_t sum_q = 0;
        for (int i = 0; i < 32; ++i) {
            const int q = std::clamp(static_cast<int>(std::lround(blk[i] * id)), -127, 127);
            dst[b].qs[i] = static_cast<std::int8_t>(q);
            sum_q += q;
        }
        dst[b].sum_q = sum_q;
    }
}

float q4_dot(std::span<const BlockQ4> w, std::span<const BlockQ8> x) {
    const std::size_t nb = std::min(w.size(), x.size());
    if (tira::asm_util::has_avx512f() && tira::asm_util::has_avx512_vnni()) {
        return w51_q4_dot_vnni(w.data(), x.data(), nb);
    }
    return w51_q4_dot_avx2(w.data(), x.data(), nb);
}

void q4_gemv(std::size_t M, std::size_t nb, const BlockQ4* W, const BlockQ8* x, float* y) {
    if (tira::asm_util::has_avx512f() && tira::asm_util::has_avx512_vnni()) {
        for (std::size_t m = 0; m < M; ++m) {
            y[m] = w51_q4_dot_vnni(W + m * nb, x, nb);
        }
        return;
    }
    std::size_t m = 0;
    for (; m + 4 <= M; m += 4) {
        w51_q4_gemv4_avx2(W + (m + 0) * nb, W + (m + 1) * nb,
                          W + (m + 2) * nb, W + (m + 3) * nb,
                          x, nb, y + m);
    }
    for (; m < M; ++m) {
        y[m] = w51_q4_dot_avx2(W + m * nb, x, nb);
    }
}

bool has_vnni_q4_symbol() noexcept {
    auto* volatile fn = &w51_q4_dot_vnni;
    return fn != nullptr;
}

}  // namespace w51
