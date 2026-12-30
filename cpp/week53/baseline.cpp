// Reference C++23 baselines for Week 53 (compiled at normal -O3 in release).
#include "tasks.hpp"

#include <algorithm>
#include <bit>
#include <cstring>

extern "C" {
void w53_aes128_ctr_only_asm(const std::uint8_t* in, std::uint8_t* out, std::size_t num_blocks,
                             const std::uint8_t* rk, std::uint64_t nonce_lo, std::uint64_t nonce_hi) noexcept;
void w53_auth_crc_clmul_only_asm(const std::uint8_t* data, std::size_t num_blocks, const std::uint8_t* h_key,
                                 std::uint64_t out_tag[3]) noexcept;
float w53_dot_avx2_asm(const float* a, const float* b, std::size_t n) noexcept;
float w53_dot_avx512_asm(const float* a, const float* b, std::size_t n) noexcept;
}

namespace w53::baseline {

namespace {

inline std::uint32_t software_crc32c_u64(std::uint32_t crc, std::uint64_t v) noexcept {
    for (int i = 0; i < 8; ++i) {
        crc ^= static_cast<std::uint32_t>((v >> (i * 8)) & 0xFFu);
        for (int b = 0; b < 8; ++b) {
            crc = (crc & 1u) ? ((crc >> 1) ^ 0x82F63B78u) : (crc >> 1);
        }
    }
    return crc;
}

inline std::pair<std::uint64_t, std::uint64_t> software_gf128_mul(std::uint64_t a_lo, std::uint64_t a_hi,
                                                                  std::uint64_t b_lo, std::uint64_t b_hi) noexcept {
    std::uint64_t z_lo = 0, z_hi = 0;
    std::uint64_t v_lo = b_lo, v_hi = b_hi;
    for (int i = 0; i < 128; ++i) {
        const std::uint64_t bit = i < 64 ? ((a_lo >> i) & 1ULL) : ((a_hi >> (i - 64)) & 1ULL);
        if (bit != 0ULL) {
            z_lo ^= v_lo;
            z_hi ^= v_hi;
        }
        const std::uint64_t top = (v_hi >> 63) & 1ULL;
        v_hi = (v_hi << 1) | (v_lo >> 63);
        v_lo <<= 1;
        if (top != 0ULL) {
            v_lo ^= 0x87ULL;  // x^128 + x^7 + x^2 + x + 1
        }
    }
    return {z_lo, z_hi};
}

}  // namespace

float scaled_dot(std::span<const float> x, std::span<const float> w, float scale, float bias) noexcept {
    const std::size_t n = std::min(x.size(), w.size());
    float sum = 0.0f;
    for (std::size_t i = 0; i < n; ++i) {
        sum += x[i] * w[i];
    }
    return sum * scale + bias;
}

void ct_cswap_u64(std::span<std::uint64_t> a, std::span<std::uint64_t> b, std::uint64_t swap_bit) noexcept {
    const std::size_t n = std::min(a.size(), b.size());
    if (swap_bit != 0) {
        for (std::size_t i = 0; i < n; ++i) {
            std::swap(a[i], b[i]);
        }
    }
}

void ct_lookup_32b(std::span<const std::array<std::uint8_t, 32>> table, std::size_t secret_idx,
                   std::array<std::uint8_t, 32>& out) noexcept {
    if (secret_idx < table.size()) {
        out = table[secret_idx];
    } else {
        out.fill(0);
    }
}

StitchAuthTag aes_ctr_sequential_auth(std::span<const std::uint8_t> in, std::span<std::uint8_t> out,
                                      const Aes128RoundKeys& keys, std::uint64_t nonce_lo, std::uint64_t nonce_hi,
                                      const std::array<std::uint8_t, 16>& h_key) noexcept {
    const std::size_t num_blocks = std::min(in.size(), out.size()) / 16u;
    if (tira::asm_util::has_aes() && tira::asm_util::has_pclmul()) {
        // Apples-to-apples two-pass sequential baseline: same AES-NI + CRC32C + PCLMULQDQ instructions,
        // executed in two separate passes rather than port-stitched in one loop.
        w53_aes128_ctr_only_asm(in.data(), out.data(), num_blocks, keys.rk.data(), nonce_lo, nonce_hi);
        std::uint64_t raw_tag[3] = {0, 0, 0};
        w53_auth_crc_clmul_only_asm(out.data(), num_blocks, h_key.data(), raw_tag);
        return StitchAuthTag{
            .crc32c = static_cast<std::uint32_t>(raw_tag[0]),
            .ghash_lo = raw_tag[1],
            .ghash_hi = raw_tag[2],
        };
    }

    // Pure software fallback when AES-NI/PCLMUL are absent
    std::uint32_t crc = 0xFFFFFFFFu;
    std::uint64_t tag_lo = 0, tag_hi = 0;
    std::uint64_t h_lo = 0, h_hi = 0;
    std::memcpy(&h_lo, h_key.data(), 8);
    std::memcpy(&h_hi, h_key.data() + 8, 8);
    for (std::size_t b = 0; b < num_blocks; ++b) {
        std::uint64_t p_lo = 0, p_hi = 0;
        std::memcpy(&p_lo, in.data() + b * 16, 8);
        std::memcpy(&p_hi, in.data() + b * 16 + 8, 8);
        const std::uint64_t c_lo = p_lo ^ (nonce_lo + b);
        const std::uint64_t c_hi = p_hi ^ nonce_hi;
        std::memcpy(out.data() + b * 16, &c_lo, 8);
        std::memcpy(out.data() + b * 16 + 8, &c_hi, 8);
        crc = software_crc32c_u64(crc, c_lo);
        crc = software_crc32c_u64(crc, c_hi);
        auto [nl, nh] = software_gf128_mul(tag_lo ^ c_lo, tag_hi ^ c_hi, h_lo, h_hi);
        tag_lo = nl;
        tag_hi = nh;
    }
    return StitchAuthTag{.crc32c = ~crc, .ghash_lo = tag_lo, .ghash_hi = tag_hi};
}

void gf2_affine_transform(std::span<const std::uint8_t> in, std::span<std::uint8_t> out, std::uint64_t matrix,
                          std::uint8_t xor_imm) noexcept {
    const std::size_t n = std::min(in.size(), out.size());
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint8_t x = in[i];
        std::uint8_t res = 0;
        for (int b = 0; b < 8; ++b) {
            const auto row = static_cast<std::uint8_t>((matrix >> ((7 - b) * 8)) & 0xFFu);
            const auto bit = static_cast<std::uint8_t>(std::popcount(static_cast<unsigned>(x & row)) & 1);
            res |= static_cast<std::uint8_t>(bit << b);
        }
        out[i] = static_cast<std::uint8_t>(res ^ xor_imm);
    }
}

void transpose_8x8_bits(std::span<const std::uint64_t> in, std::span<std::uint64_t> out) noexcept {
    const std::size_t n = std::min(in.size(), out.size());
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint64_t x = in[i];
        std::uint64_t y = 0;
        for (int r = 0; r < 8; ++r) {
            for (int c = 0; c < 8; ++c) {
                if (((x >> (r * 8 + c)) & 1ULL) != 0ULL) {
                    y |= 1ULL << (c * 8 + r);
                }
            }
        }
        out[i] = y;
    }
}

void unpack_2bit_weights(std::span<const std::uint8_t> packed, std::span<std::int8_t> out) noexcept {
    const std::size_t n = std::min(packed.size(), out.size() / 4u);
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint8_t b = packed[i];
        out[i * 4u + 0u] = static_cast<std::int8_t>(static_cast<int>((b >> 0) & 3u) - 2);
        out[i * 4u + 1u] = static_cast<std::int8_t>(static_cast<int>((b >> 2) & 3u) - 2);
        out[i * 4u + 2u] = static_cast<std::int8_t>(static_cast<int>((b >> 4) & 3u) - 2);
        out[i * 4u + 3u] = static_cast<std::int8_t>(static_cast<int>((b >> 6) & 3u) - 2);
    }
}

// Intentionally prevents GCC -O3 from replacing this scalar reference loop with a
// PLT call to glibc's hand-written AVX2 strlen (bench_task5 also prints a direct
// comparison against glibc std::strlen alongside this scalar reference).
#if defined(__GNUC__) && !defined(__clang__)
[[gnu::optimize("no-tree-loop-distribute-patterns")]]
#endif
std::size_t scalar_strlen(const char* s) noexcept {
    std::size_t len = 0;
    while (s[len] != '\0') {
#if defined(__clang__)
        asm volatile("" : "+r"(len));
#endif
        ++len;
    }
    return len;
}

const void* scalar_memchr(const void* s, int c, std::size_t n) noexcept {
    const auto* p = static_cast<const unsigned char*>(s);
    const auto target = static_cast<unsigned char>(c);
    for (std::size_t i = 0; i < n; ++i) {
        if (p[i] == target) return p + i;
    }
    return nullptr;
}

float dot_branch_dispatched(std::span<const float> a, std::span<const float> b) noexcept {
    const std::size_t n = std::min(a.size(), b.size());
    if (n == 0) return 0.0f;
    // Runtime branch + CPUID check on every call (contrasted with zero-branch IFUNC)
    if (tira::asm_util::has_avx512f()) {
        return w53_dot_avx512_asm(a.data(), b.data(), n);
    }
    return w53_dot_avx2_asm(a.data(), b.data(), n);
}

void* byte_memcpy(void* dst, const void* src, std::size_t n) noexcept {
    auto* d = static_cast<std::uint8_t*>(dst);
    const auto* s = static_cast<const std::uint8_t*>(src);
    for (std::size_t i = 0; i < n; ++i) {
        d[i] = s[i];
    }
    return dst;
}

void quantized_mlp_forward(std::size_t m, std::size_t n, std::size_t k, bool apply_relu, std::span<const float> x,
                           std::span<const std::int8_t> w_q, std::span<const float> scale, std::span<const float> bias,
                           std::span<float> y) noexcept {
    for (std::size_t row = 0; row < m; ++row) {
        const float* x_row = x.data() + row * k;
        float* y_row = y.data() + row * n;
        for (std::size_t col = 0; col < n; ++col) {
            const std::int8_t* w_row = w_q.data() + col * k;
            float acc = 0.0f;
            for (std::size_t j = 0; j < k; ++j) {
                acc += x_row[j] * static_cast<float>(w_row[j]);
            }
            float val = acc * scale[col] + bias[col];
            if (apply_relu && val < 0.0f) val = 0.0f;
            y_row[col] = val;
        }
    }
}

}  // namespace w53::baseline
