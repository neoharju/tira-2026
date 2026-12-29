// Week 50 baselines: idiomatic C++ compiled at full -O3 -march=x86-64-v3 with
// GCC 16 (no artificial handicaps). Every task demonstrates a real microarchitectural
// limit or compiler blind spot where Intel-syntax assembly measurably wins.
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

#include "tasks.hpp"

namespace w50::baseline {

std::uint64_t abi_mix(std::span<const std::uint64_t> a, std::span<const std::uint64_t> b,
                      std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                      std::uint64_t seed) {
    __extension__ using u128 = unsigned __int128;
    const std::size_t n = std::min(a.size(), b.size());
    std::uint64_t acc = 0;
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint64_t u = a[i] ^ mask;
        const std::uint64_t v = b[i] + bias;
        const u128 prod = static_cast<u128>(u) * static_cast<u128>(v);
        const auto lo = static_cast<std::uint64_t>(prod);
        const auto hi = static_cast<std::uint64_t>(prod >> 64);
        acc += (lo ^ hi);
    }
    return (acc + seed) ^ scale;
}

// High register-pressure 7x16 FMA loop: 14 accumulators + 2 B vectors +
// 1 A broadcast = 17 live values on 16 YMM registers.
// GCC 16.2 -O3 -march=x86-64-v3 spills c[6][8..15] to [rsp - 120] every K-step.
void fma_7x16_nospill(std::size_t K, const float* __restrict A, const float* __restrict B,
                      float* __restrict C) {
    float c[7][16] = {};
    for (std::size_t k = 0; k < K; ++k) {
        const float* bk = B + k * 16;
        for (int i = 0; i < 7; ++i) {
            const float a = A[k * 7 + i];
            for (int j = 0; j < 16; ++j) {
                c[i][j] = std::fmaf(a, bk[j], c[i][j]);
            }
        }
    }
    for (int i = 0; i < 7; ++i) {
        for (int j = 0; j < 16; ++j) {
            C[i * 16 + j] = c[i][j];
        }
    }
}

std::uint64_t dsb_checksum(std::span<const std::uint32_t> data) {
    std::uint64_t s0 = 0, s1 = 0, s2 = 0, s3 = 0;
    std::size_t i = 0;
    for (; i + 1 < data.size(); i += 2) {
        const std::uint64_t x = data[i];
        const std::uint64_t y = data[i + 1];
        s0 += x + 1u;
        s1 = (s1 ^ y) + 3u;
        s2 += x + 5u;
        s3 += y + 7u;
    }
    if (i < data.size()) {
        const std::uint64_t x = data[i];
        s0 += x + 1u;
        s2 += x + 5u;
    }
    return s0 + s1 + s2 + s3;
}

// GCC 16.2 -O3 emits a conditional jump (jg) for this stateful loop, suffering
// ~17-cycle misprediction penalties on unpredictable 50/50 entropy.
std::uint64_t select_unpredictable(std::span<const std::int64_t> a,
                                   std::span<const std::uint64_t> b,
                                   std::int64_t thresh) {
    const std::size_t n = std::min(a.size(), b.size());
    std::uint64_t s = 1;
    for (std::size_t i = 0; i < n; ++i) {
        if (a[i] > thresh) {
            s = s * 3u + b[i];
        } else {
            s = (s ^ b[i]) + 7u;
        }
    }
    return s;
}

// GCC 16.2 -O3 emits cmovl here, serializing the loop-carried dependency on
// `best` even when 99.9% of elements are smaller and a predicted branch wins.
ArgMax argmax_biased(std::span<const std::int64_t> a) {
    if (a.empty()) return {};
    std::int64_t best = a[0];
    std::size_t best_i = 0;
    for (std::size_t i = 1; i < a.size(); ++i) {
        if (a[i] > best) {
            best = a[i];
            best_i = i;
        }
    }
    return {best, best_i};
}

// Inline error & overflow checking inside the hot loop (bloats hot loop with
// cold branches and error-bookkeeping registers).
CheckedResult checked_accumulate(std::span<const std::int64_t> values, std::int64_t max_abs) {
    CheckedResult res{};
    const std::int64_t neg_max = -max_abs;
    for (std::size_t i = 0; i < values.size(); ++i) {
        const std::int64_t v = values[i];
        if (v > max_abs || v < neg_max) {
            if (res.error_count == 0) res.first_error_index = i;
            ++res.error_count;
            continue;
        }
        std::int64_t next = 0;
        if (__builtin_add_overflow(res.sum, v, &next)) {
            if (res.error_count == 0) res.first_error_index = i;
            ++res.error_count;
            continue;
        }
        res.sum = next;
    }
    return res;
}

void unpack_q4_blocks(std::span<const Q4Block> blocks, std::span<float> out) {
    for (std::size_t b = 0; b < blocks.size(); ++b) {
        const float scale = blocks[b].scale;
        const std::uint8_t* qs = blocks[b].qs;
        float* dst = out.data() + b * 32;
        for (int i = 0; i < 16; ++i) {
            const int lo = static_cast<int>(qs[i] & 0x0Fu) - 8;
            const int hi = static_cast<int>(qs[i] >> 4) - 8;
            dst[i] = static_cast<float>(lo) * scale;
            dst[i + 16] = static_cast<float>(hi) * scale;
        }
    }
}

// Strict IEEE-754 order prevents GCC -O3 (without -ffast-math) from breaking
// the serial dependency chains, leaving FMA ports 0 and 1 severely underutilized.
DualDotResult dual_dot_energy(std::span<const float> x, std::span<const float> y) {
    const std::size_t n = std::min(x.size(), y.size());
    float s_xx = 0.0f;
    float s_xy = 0.0f;
    for (std::size_t i = 0; i < n; ++i) {
        s_xx = std::fmaf(x[i], x[i], s_xx);
        s_xy = std::fmaf(x[i], y[i], s_xy);
    }
    return {static_cast<double>(s_xx), static_cast<double>(s_xy)};
}

}  // namespace w50::baseline
