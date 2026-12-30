// Tests for Week 53: Runtime JIT Codegen, Constant-Time Assembly & Function Stitching.
#include <doctest/doctest.h>
#include <sys/mman.h>
#include <unistd.h>

#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <random>
#include <vector>

#include "tasks.hpp"

using namespace w53;

namespace {

struct GuardedPage {
    std::uint8_t* base = nullptr;
    std::size_t page_size = 4096;

    GuardedPage() {
        const long p = sysconf(_SC_PAGESIZE);
        page_size = p > 0 ? static_cast<std::size_t>(p) : 4096u;
        void* mem = mmap(nullptr, 2 * page_size, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        REQUIRE(mem != MAP_FAILED);
        // Protect page 1 as PROT_NONE so any 1-byte over-read past page 0 immediately segfaults
        REQUIRE(mprotect(static_cast<std::uint8_t*>(mem) + page_size, page_size, PROT_NONE) == 0);
        base = static_cast<std::uint8_t*>(mem);
    }
    ~GuardedPage() {
        if (base != nullptr) {
            munmap(base, 2 * page_size);
        }
    }
    GuardedPage(const GuardedPage&) = delete;
    GuardedPage& operator=(const GuardedPage&) = delete;
};

}  // namespace

TEST_CASE("task1: runtime x86-64 JIT scaled dot matches C++ baseline across shapes") {
    std::mt19937 rng(0x5301u);
    std::uniform_real_distribution<float> dist(-2.0f, 2.0f);

    for (const std::size_t k : {std::size_t{0}, std::size_t{1}, std::size_t{7}, std::size_t{8}, std::size_t{15},
                                std::size_t{31}, std::size_t{32}, std::size_t{64}, std::size_t{127}, std::size_t{256},
                                std::size_t{512}, std::size_t{535}}) {
        std::vector<float> x(k), w(k);
        for (std::size_t i = 0; i < k; ++i) {
            x[i] = dist(rng);
            w[i] = dist(rng);
        }
        const float scale = 0.375f;
        const float bias = -1.25f;
        JitScaledDot jit(k, scale, bias);
        CHECK(jit.code_bytes() > 0);

        const float got = jit(x.data(), w.data());
        const float want = baseline::scaled_dot(x, w, scale, bias);
        CHECK(got == doctest::Approx(want).epsilon(1e-4));
    }
}

TEST_CASE("task2: constant-time .S cswap and 32-byte table lookup") {
    SUBCASE("ct_cswap_u64 across swap_bit values") {
        for (const std::uint64_t bit : std::array<std::uint64_t, 5>{0, 1, 2, 42, ~std::uint64_t{0}}) {
            std::vector<std::uint64_t> a1{10, 20, 30, 40, 50}, b1{100, 200, 300, 400, 500};
            auto a2 = a1, b2 = b1;
            ct_cswap_u64(a1, b1, bit);
            baseline::ct_cswap_u64(a2, b2, bit);
            CHECK(a1 == a2);
            CHECK(b1 == b2);
        }
        // Empty span is safe
        std::vector<std::uint64_t> empty_a, empty_b;
        ct_cswap_u64(empty_a, empty_b, 1);
    }

    SUBCASE("ct_lookup_32b across all entries and out-of-range index") {
        std::vector<std::array<std::uint8_t, 32>> table(37);
        for (std::size_t i = 0; i < table.size(); ++i) {
            for (std::size_t j = 0; j < 32; ++j) {
                table[i][j] = static_cast<std::uint8_t>((i * 31u + j * 7u) & 0xFFu);
            }
        }
        for (std::size_t idx = 0; idx <= table.size(); ++idx) {
            std::array<std::uint8_t, 32> got{}, want{};
            ct_lookup_32b(table, idx, got);
            baseline::ct_lookup_32b(table, idx, want);
            CHECK(got == want);
        }
    }

    SUBCASE("Welch t-statistic harness executes cleanly") {
        const double t = measure_ct_cswap_welch_t(256);
        CHECK(std::isfinite(t));
    }
}

TEST_CASE("task3: port-stitched AES-128-CTR + CRC32C + PCLMULQDQ matches sequential baseline") {
    // FIPS-197 Appendix B test key
    const std::array<std::uint8_t, 16> key = {0x2b, 0x7e, 0x15, 0x16, 0x28, 0xae, 0xd2, 0xa6,
                                              0xab, 0xf7, 0x15, 0x88, 0x09, 0xcf, 0x4f, 0x3c};
    const std::array<std::uint8_t, 16> h_key = {0x66, 0xe9, 0x4b, 0xd4, 0xef, 0x8a, 0x2c, 0x3b,
                                                0x88, 0x4c, 0xfa, 0x59, 0xca, 0x34, 0x2b, 0x2e};
    const Aes128RoundKeys rk = expand_aes128_key(key);

    std::mt19937_64 rng(0x5303ULL);
    for (const std::size_t blocks : {std::size_t{0}, std::size_t{1}, std::size_t{3}, std::size_t{4},
                                     std::size_t{5}, std::size_t{8}, std::size_t{11}, std::size_t{259}}) {
        std::vector<std::uint8_t> plain(blocks * 16);
        for (auto& b : plain) b = static_cast<std::uint8_t>(rng() & 0xFFu);
        std::vector<std::uint8_t> ct_stitch(blocks * 16), ct_seq(blocks * 16);

        const std::uint64_t nonce_lo = 0xFFFFFFFFFFFFFFFEULL;  // also tests 64-bit counter carry into nonce_hi!
        const std::uint64_t nonce_hi = 0x0123456789ABCDEFULL;

        const StitchAuthTag t_stitch = aes_ctr_stitch_auth(plain, ct_stitch, rk, nonce_lo, nonce_hi, h_key);
        const StitchAuthTag t_seq = baseline::aes_ctr_sequential_auth(plain, ct_seq, rk, nonce_lo, nonce_hi, h_key);

        CHECK(ct_stitch == ct_seq);
        CHECK(t_stitch == t_seq);

        // CTR self-inverse check: re-encrypting ciphertext recovers plaintext
        std::vector<std::uint8_t> recovered(blocks * 16);
        (void)aes_ctr_stitch_auth(ct_stitch, recovered, rk, nonce_lo, nonce_hi, h_key);
        CHECK(recovered == plain);
    }
}

TEST_CASE("task4: GFNI / AVX2 8x8 bit-matrix affine, transpose, and 2-bit unpack match scalar baseline") {
    std::mt19937_64 rng(0x5304ULL);

    SUBCASE("gf2_affine_transform identity, bit-reverse, and random matrices") {
        for (const std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{31}, std::size_t{32}, std::size_t{259}}) {
            std::vector<std::uint8_t> in(n), got(n), want(n);
            for (auto& b : in) b = static_cast<std::uint8_t>(rng() & 0xFFu);

            for (const std::uint64_t mat : {kGfniIdentityMatrix, kGfniBitReverseMatrix, rng()}) {
                const auto ximm = static_cast<std::uint8_t>(rng() & 0xFFu);
                gf2_affine_transform(in, got, mat, ximm);
                baseline::gf2_affine_transform(in, want, mat, ximm);
                CHECK(got == want);
            }
        }
    }

    SUBCASE("transpose_8x8_bits") {
        for (const std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{3}, std::size_t{4}, std::size_t{19}}) {
            std::vector<std::uint64_t> in(n), got(n), want(n), roundtrip(n);
            for (auto& v : in) v = rng();
            transpose_8x8_bits(in, got);
            baseline::transpose_8x8_bits(in, want);
            CHECK(got == want);
            transpose_8x8_bits(got, roundtrip);
            CHECK(roundtrip == in);
        }
    }

    SUBCASE("unpack_2bit_weights") {
        for (const std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{7}, std::size_t{8}, std::size_t{67}}) {
            std::vector<std::uint8_t> packed(n);
            for (auto& b : packed) b = static_cast<std::uint8_t>(rng() & 0xFFu);
            std::vector<std::int8_t> got(n * 4), want(n * 4);
            unpack_2bit_weights(packed, got);
            baseline::unpack_2bit_weights(packed, want);
            CHECK(got == want);
        }
    }
}

TEST_CASE("task5: page-safe SIMD strlen and memchr abutting PROT_NONE guard page") {
    GuardedPage gp;
    const std::size_t page = gp.page_size;

    SUBCASE("strlen abutting PROT_NONE guard page for every length 0..260") {
        for (std::size_t len = 0; len <= 260; ++len) {
            // Place string so its NUL terminator sits at the VERY LAST readable byte (page - 1)
            char* s = reinterpret_cast<char*>(gp.base + page - 1 - len);
            std::memset(s, 'A', len);
            s[len] = '\0';
            CHECK(pagesafe_strlen(s) == len);
            CHECK(pagesafe_strlen(s) == baseline::scalar_strlen(s));
        }
    }

    SUBCASE("memchr abutting PROT_NONE guard page with match and no-match") {
        for (std::size_t len = 0; len <= 128; ++len) {
            std::uint8_t* buf = gp.base + page - len;
            std::memset(buf, 'B', len);
            // Not found: must NOT cross into PROT_NONE guard page!
            CHECK(pagesafe_memchr(buf, 'Z', len) == nullptr);
            if (len > 0) {
                // Match at very last byte abutting guard page
                buf[len - 1] = 'Z';
                CHECK(pagesafe_memchr(buf, 'Z', len) == buf + len - 1);
                CHECK(pagesafe_memchr(buf, 'Z', len) == baseline::scalar_memchr(buf, 'Z', len));
                // Match at first byte
                buf[0] = 'Z';
                CHECK(pagesafe_memchr(buf, 'Z', len) == buf);
            }
        }
    }
}

TEST_CASE("task6: ELF IFUNC dot product dispatches cleanly and matches baseline") {
    const char* isa = active_ifunc_isa();
    CHECK((std::strcmp(isa, "avx2") == 0 || std::strcmp(isa, "avx512f") == 0));

    std::mt19937 rng(0x5306u);
    std::uniform_real_distribution<float> dist(-1.5f, 1.5f);
    for (const std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{7}, std::size_t{8}, std::size_t{31},
                                std::size_t{32}, std::size_t{63}, std::size_t{64}, std::size_t{1025}}) {
        std::vector<float> a(n), b(n);
        for (std::size_t i = 0; i < n; ++i) {
            a[i] = dist(rng);
            b[i] = dist(rng);
        }
        const float got = dot_ifunc(a, b);
        const float want = baseline::dot_branch_dispatched(a, b);
        const float ref = baseline::scaled_dot(a, b, 1.0f, 0.0f);
        CHECK(got == doctest::Approx(want).epsilon(1e-5));
        CHECK(got == doctest::Approx(ref).epsilon(1e-4));
    }
}

TEST_CASE("task7: overlapping small + streaming memcpy with alignment and canary guards") {
    constexpr std::uint8_t kCanary = 0xA5;
    std::mt19937 rng(0x5307u);

    // Exhaustively test every size 0..260 across multiple src/dst alignments
    std::vector<std::uint8_t> src_buf(600), dst_buf(600);
    for (auto& b : src_buf) b = static_cast<std::uint8_t>(rng() & 0xFFu);

    for (const std::size_t off_d : {std::size_t{0}, std::size_t{1}, std::size_t{7}, std::size_t{15}, std::size_t{31}}) {
        for (const std::size_t off_s : {std::size_t{0}, std::size_t{3}, std::size_t{17}}) {
            for (std::size_t n = 0; n <= 260; ++n) {
                std::fill(dst_buf.begin(), dst_buf.end(), kCanary);
                std::uint8_t* d = dst_buf.data() + 32 + off_d;
                const std::uint8_t* s = src_buf.data() + 32 + off_s;
                void* ret = fast_memcpy(d, s, n);
                CHECK(ret == d);
                // Verify canary bytes immediately before and after [d, d+n) are untouched
                for (std::size_t k = 0; k < 32 + off_d; ++k) CHECK(dst_buf[k] == kCanary);
                CHECK(std::memcmp(d, s, n) == 0);
                for (std::size_t k = 32 + off_d + n; k < dst_buf.size(); ++k) CHECK(dst_buf[k] == kCanary);
            }
        }
    }

    // Large copy exceeding 256 KiB non-temporal threshold (with unaligned dst & non-multiple length)
    constexpr std::size_t kLarge = 300'000 + 19;
    std::vector<std::uint8_t> lsrc(kLarge + 64), ldst(kLarge + 128, kCanary);
    for (std::size_t i = 0; i < lsrc.size(); ++i) lsrc[i] = static_cast<std::uint8_t>((i * 131u + 7u) & 0xFFu);
    void* lret = fast_memcpy(ldst.data() + 13, lsrc.data() + 5, kLarge);
    CHECK(lret == ldst.data() + 13);
    for (std::size_t i = 0; i < 13; ++i) CHECK(ldst[i] == kCanary);
    CHECK(std::memcmp(ldst.data() + 13, lsrc.data() + 5, kLarge) == 0);
    for (std::size_t i = 13 + kLarge; i < ldst.size(); ++i) CHECK(ldst[i] == kCanary);
}

TEST_CASE("task8: JIT quantized INT8xFP32 MLP matches baseline across shapes and ReLU toggle") {
    std::mt19937 rng(0x5308u);
    std::uniform_real_distribution<float> fdist(-1.5f, 1.5f);
    std::uniform_int_distribution<int> idist(-127, 127);

    struct Shape {
        std::size_t m, n, k;
        bool relu;
    };
    const std::array<Shape, 5> shapes = {{
        {4, 16, 32, false},
        {5, 19, 64, true},
        {3, 24, 128, true},
        {8, 32, 256, true},
        {4, 12, 264, false},  // K = 33 * 8 (tests odd-chunk tail after 2x unrolled loop!)
    }};

    for (const auto& s : shapes) {
        std::vector<float> x(s.m * s.k), scale(s.n), bias(s.n), y_jit(s.m * s.n), y_base(s.m * s.n);
        std::vector<std::int8_t> w_q(s.n * s.k);
        for (auto& v : x) v = fdist(rng);
        for (auto& v : w_q) v = static_cast<std::int8_t>(idist(rng));
        for (auto& v : scale) v = 0.01f + std::abs(fdist(rng)) * 0.05f;
        for (auto& v : bias) v = fdist(rng);

        JitQuantizedMlp mlp(s.k, s.relu);
        CHECK(mlp.code_bytes() > 0);
        mlp.forward(s.m, s.n, x, w_q, scale, bias, y_jit);
        baseline::quantized_mlp_forward(s.m, s.n, s.k, s.relu, x, w_q, scale, bias, y_base);

        for (std::size_t i = 0; i < y_jit.size(); ++i) {
            CHECK(y_jit[i] == doctest::Approx(y_base[i]).epsilon(1e-3).scale(1.0));
        }
    }
}
