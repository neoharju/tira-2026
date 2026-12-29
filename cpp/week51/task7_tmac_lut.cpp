#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

#include "tasks.hpp"

extern "C" void w51_tmac_tile32_avx2(const std::int8_t* lut, const std::uint8_t* W,
                                     std::size_t n_groups, std::int32_t* out32,
                                     int unsigned_mode);

namespace w51 {

namespace {
inline std::size_t round_up32(std::size_t m) noexcept { return (m + 31) / 32 * 32; }
}  // namespace

// Packs M x K signed 2-bit weights w in {-2, -1, 0, +1} (where w = b0 - 2*b1)
// into 32-row tiles of 32 bytes per 4-column group.
TmacWeights2Bit pack_tmac_2bit(std::size_t M, std::size_t K,
                               std::span<const std::int8_t> w_i2,
                               std::span<const float> row_scales) {
    TmacWeights2Bit out;
    out.M = M;
    out.K = K;
    out.row_scales.assign(row_scales.begin(), row_scales.begin() + static_cast<std::ptrdiff_t>(M));
    const std::size_t n_groups = K / 4;
    const std::size_t n_tiles = round_up32(M) / 32;
    out.packed.assign(n_tiles * n_groups * 32, 0);

    for (std::size_t t = 0; t < n_tiles; ++t) {
        std::uint8_t* tile_dst = out.packed.data() + t * n_groups * 32;
        for (std::size_t g = 0; g < n_groups; ++g) {
            std::uint8_t* grp_dst = tile_dst + g * 32;
            for (std::size_t r = 0; r < 32; ++r) {
                const std::size_t row = t * 32 + r;
                if (row >= M) {
                    grp_dst[r] = 0;
                    continue;
                }
                const std::int8_t* wrow = w_i2.data() + row * K + g * 4;
                std::uint8_t lo = 0, hi = 0;
                for (int bit = 0; bit < 4; ++bit) {
                    // w = b0 - 2*b1:
                    //   0 -> (0,0), +1 -> (1,0), -2 -> (0,1), -1 -> (1,1)
                    const int w = static_cast<int>(wrow[bit]);
                    const unsigned b0 = static_cast<unsigned>(w & 1);
                    const unsigned b1 = static_cast<unsigned>((w < 0) ? 1 : 0);
                    lo |= static_cast<std::uint8_t>(b0 << bit);
                    hi |= static_cast<std::uint8_t>(b1 << bit);
                }
                grp_dst[r] = static_cast<std::uint8_t>(lo | (hi << 4));
            }
        }
    }
    return out;
}

void build_tmac_lut(std::span<const std::int8_t> x_q, std::span<std::int8_t> lut_out) {
    const std::size_t n_groups = std::min(x_q.size() / 4, lut_out.size() / 16);
    for (std::size_t g = 0; g < n_groups; ++g) {
        const int a0 = x_q[g * 4 + 0];
        const int a1 = x_q[g * 4 + 1];
        const int a2 = x_q[g * 4 + 2];
        const int a3 = x_q[g * 4 + 3];
        std::int8_t* dst = lut_out.data() + g * 16;
        dst[0] = 0;
        dst[1] = static_cast<std::int8_t>(a0);
        dst[2] = static_cast<std::int8_t>(a1);
        dst[3] = static_cast<std::int8_t>(a0 + a1);
        dst[4] = static_cast<std::int8_t>(a2);
        dst[5] = static_cast<std::int8_t>(a0 + a2);
        dst[6] = static_cast<std::int8_t>(a1 + a2);
        dst[7] = static_cast<std::int8_t>(a0 + a1 + a2);
        dst[8] = static_cast<std::int8_t>(a3);
        dst[9] = static_cast<std::int8_t>(a0 + a3);
        dst[10] = static_cast<std::int8_t>(a1 + a3);
        dst[11] = static_cast<std::int8_t>(a0 + a1 + a3);
        dst[12] = static_cast<std::int8_t>(a2 + a3);
        dst[13] = static_cast<std::int8_t>(a0 + a2 + a3);
        dst[14] = static_cast<std::int8_t>(a1 + a2 + a3);
        dst[15] = static_cast<std::int8_t>(a0 + a1 + a2 + a3);
    }
}

void tmac_gemv_2bit(const TmacWeights2Bit& W, std::span<const std::int8_t> x_q,
                    float x_scale, std::span<float> y) {
    if (W.M == 0) return;
    const std::size_t n_groups = W.K / 4;
    const std::size_t n_tiles = round_up32(W.M) / 32;

    thread_local std::vector<std::int8_t> lut;
    if (lut.size() < n_groups * 16) lut.resize(n_groups * 16);
    build_tmac_lut(x_q.first(W.K), std::span<std::int8_t>(lut.data(), n_groups * 16));

    alignas(32) std::array<std::int32_t, 32> acc{};
    for (std::size_t t = 0; t < n_tiles; ++t) {
        const std::uint8_t* tile_w = W.packed.data() + t * n_groups * 32;
        w51_tmac_tile32_avx2(lut.data(), tile_w, n_groups, acc.data(), 0);
        const std::size_t rmax = std::min<std::size_t>(32, W.M - t * 32);
        for (std::size_t r = 0; r < rmax; ++r) {
            const std::size_t row = t * 32 + r;
            y[row] = static_cast<float>(acc[r]) * W.row_scales[row] * x_scale;
        }
    }
}

// 4-bit signed weight w in [-8..+7] decomposed identically as:
//   w = (b0 + 2*b1) + 4 * (b2 - 2*b3)
// reusing the exact same multiplier-free vpshufb LUT engine for both 2-bit slices!
void tmac_gemv_4bit(std::size_t M, std::size_t K,
                    std::span<const std::int8_t> w_i4,
                    std::span<const float> row_scales,
                    std::span<const std::int8_t> x_q,
                    float x_scale,
                    std::span<float> y) {
    if (M == 0) return;
    const std::size_t n_groups = K / 4;
    const std::size_t n_tiles = round_up32(M) / 32;

    std::vector<std::int8_t> lut(n_groups * 16);
    build_tmac_lut(x_q.first(K), lut);

    std::vector<std::uint8_t> packed_lo(n_groups * 32);
    std::vector<std::uint8_t> packed_hi(n_groups * 32);
    alignas(32) std::array<std::int32_t, 32> acc_lo{}, acc_hi{};

    for (std::size_t t = 0; t < n_tiles; ++t) {
        for (std::size_t g = 0; g < n_groups; ++g) {
            for (std::size_t r = 0; r < 32; ++r) {
                const std::size_t row = t * 32 + r;
                if (row >= M) {
                    packed_lo[g * 32 + r] = 0;
                    packed_hi[g * 32 + r] = 0;
                    continue;
                }
                const std::int8_t* wrow = w_i4.data() + row * K + g * 4;
                std::uint8_t b0 = 0, b1 = 0, b2 = 0, b3 = 0;
                for (int bit = 0; bit < 4; ++bit) {
                    // 2's complement 4 bits: w = b0 + 2*b1 + 4*b2 - 8*b3
                    const unsigned u = static_cast<unsigned>(wrow[bit]) & 0x0Fu;
                    b0 |= static_cast<std::uint8_t>(((u >> 0) & 1u) << bit);
                    b1 |= static_cast<std::uint8_t>(((u >> 1) & 1u) << bit);
                    b2 |= static_cast<std::uint8_t>(((u >> 2) & 1u) << bit);
                    b3 |= static_cast<std::uint8_t>(((u >> 3) & 1u) << bit);
                }
                packed_lo[g * 32 + r] = static_cast<std::uint8_t>(b0 | (b1 << 4));
                packed_hi[g * 32 + r] = static_cast<std::uint8_t>(b2 | (b3 << 4));
            }
        }
        w51_tmac_tile32_avx2(lut.data(), packed_lo.data(), n_groups, acc_lo.data(), 1);
        w51_tmac_tile32_avx2(lut.data(), packed_hi.data(), n_groups, acc_hi.data(), 0);

        const std::size_t rmax = std::min<std::size_t>(32, M - t * 32);
        for (std::size_t r = 0; r < rmax; ++r) {
            const std::size_t row = t * 32 + r;
            const std::int32_t total = acc_lo[r] + (acc_hi[r] << 2);
            y[row] = static_cast<float>(total) * row_scales[row] * x_scale;
        }
    }
}

}  // namespace w51
