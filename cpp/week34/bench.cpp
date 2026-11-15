// Speed goals for week 34. Run in the release build: ./w34_bench [task]
// Tasks 3 and 4 need AVX-512, and tasks 7 and 8 need GCC 16 (<simd>). The goals
// were calibrated with GCC 16.2 on two virtual machines with 4 cores: an Intel
// Xeon of the Granite Rapids generation, and one of the Emerald Rapids
// generation. Each goal is the lower one of the two. Calibrate them again on
// the course machine (cpp/CALIBRATION.md).
#include <algorithm>
#include <bit>
#include <cstring>
#include <string>

#include "tasks.hpp"
#include "tira.hpp"

using namespace w34;

namespace {

// Fast random numbers for large inputs (xorshift64*).
struct Random {
    std::uint64_t s;
    explicit Random(std::uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ULL + 0x632BE59BD9B4E019ULL) {}
    std::uint64_t operator()() {
        s ^= s >> 12;
        s ^= s << 25;
        s ^= s >> 27;
        return s * 0x2545F4914F6CDD1DULL;
    }
};

bool skipped(std::string_view task, std::string_view why) {
    std::println("{}: SKIPPED, {}", task, why);
    return false;
}

// Most benchmarks call the function many times on data in the cache, and
// change one value before each call. Thus each call has another result.

bool bench_popcount() {
    const std::size_t n = 4096;  // 32 KB: the L1 cache
    const int calls = 4000;
    std::vector<std::uint64_t> a, b;
    std::uint64_t want = 0, got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a.resize(n);
            for (auto& w : a) w = rng();
            b = a;
        },
        [&] {
            std::uint64_t s = 0;
            for (int i = 0; i < calls; ++i) {
                a[static_cast<std::size_t>(i) * 37 % n] += 0x9E3779B97F4A7C15ULL;
                s += baseline::count_bits(a);
            }
            want = s;
        },
        [&] {
            std::uint64_t s = 0;
            for (int i = 0; i < calls; ++i) {
                b[static_cast<std::size_t>(i) * 37 % n] += 0x9E3779B97F4A7C15ULL;
                s += count_bits(b);
            }
            got = s;
        },
        [&] { return got == want; }, 9, 341);
    return tira::report("task1 count_bits, 32 KB", t, 1.5);
}

bool bench_hex() {
    const std::size_t n = 4096;  // 8 KB of text give 4 KB of bytes
    const int calls = 4000;
    const std::string_view digits = "0123456789abcdefABCDEF";
    std::string text_a, text_b;
    std::vector<std::uint8_t> want(n), got(n);
    std::uint64_t ok_want = 0, ok_got = 0, sum_want = 0, sum_got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            text_a.resize(2 * n);
            for (char& c : text_a) c = digits[rng() % digits.size()];
            text_b = text_a;
        },
        [&] {
            ok_want = sum_want = 0;
            for (int i = 0; i < calls; ++i) {
                const std::size_t at = static_cast<std::size_t>(i) * 61 % (2 * n);
                text_a[at] = digits[static_cast<std::size_t>(i) % digits.size()];
                ok_want += baseline::hex_decode(text_a, want);
                sum_want += want[at / 2];
            }
        },
        [&] {
            ok_got = sum_got = 0;
            for (int i = 0; i < calls; ++i) {
                const std::size_t at = static_cast<std::size_t>(i) * 61 % (2 * n);
                text_b[at] = digits[static_cast<std::size_t>(i) % digits.size()];
                ok_got += hex_decode(text_b, got);
                sum_got += got[at / 2];
            }
        },
        [&] { return got == want && ok_got == ok_want && sum_got == sum_want; }, 9, 342);
    return tira::report("task2 hex_decode, 8 KB", t, 6.4);
}

bool bench_filter() {
    const std::string_view task = "task3 filter, AVX-512";
    if (!has_avx512()) return skipped("task3", "this CPU has no AVX-512 (measure on the course machine)");
    const std::size_t n = std::size_t{1} << 16;  // 256 KB
    const int calls = 200;
    std::vector<std::int32_t> a, b, want(n + 16), got(n + 16);
    std::int32_t first = 0, last = 0;
    std::uint64_t k_want = 0, k_got = 0;
    std::size_t last_k = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a.resize(n);
            for (auto& v : a) v = static_cast<std::int32_t>(rng() % 1000);
            b = a;
            first = static_cast<std::int32_t>(rng() % 300);         // 30 % to 60 % of the values stay
            last = first + 300 + static_cast<std::int32_t>(rng() % 300);
        },
        [&] {
            k_want = 0;
            for (int i = 0; i < calls; ++i) {
                a[static_cast<std::size_t>(i) * 331 % n] = i;
                k_want += last_k = baseline::filter(a, first, last, want);
            }
        },
        [&] {
            k_got = 0;
            std::size_t k = 0;
            for (int i = 0; i < calls; ++i) {
                b[static_cast<std::size_t>(i) * 331 % n] = i;
                k_got += k = filter(b, first, last, got);
            }
            tira::keep(k);
        },
        [&] { return k_got == k_want && std::equal(got.begin(), got.begin() + static_cast<std::ptrdiff_t>(last_k), want.begin()); }, 9,
        343);
    return tira::report(task, t, 3.6);
}

bool bench_expand() {
    const std::string_view task = "task4 expand, AVX-512";
    if (!has_avx512()) return skipped("task4", "this CPU has no AVX-512 (measure on the course machine)");
    const std::size_t n = std::size_t{1} << 16;
    const int calls = 200;
    std::vector<std::uint8_t> valid;
    std::vector<std::int32_t> values_a, values_b, want(n), got(n);
    std::uint64_t sum_want = 0, sum_got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            valid.assign(n / 8, 0);
            std::size_t ones = 0;
            for (auto& byte : valid) {
                for (int bit = 0; bit < 8; ++bit)
                    if (rng() % 10 < 7) byte = static_cast<std::uint8_t>(byte | (1u << bit));  // 70 % of the rows have a value
                ones += static_cast<std::size_t>(std::popcount(static_cast<unsigned>(byte)));
            }
            values_a.resize(ones);
            for (auto& v : values_a) v = static_cast<std::int32_t>(rng() % 1'000'000);
            values_b = values_a;
        },
        [&] {
            sum_want = 0;
            for (int i = 0; i < calls; ++i) {
                values_a[static_cast<std::size_t>(i) * 331 % values_a.size()] = i;
                baseline::expand(values_a, valid, -1, want);
                sum_want += static_cast<std::uint64_t>(want[static_cast<std::size_t>(i) * 977 % n]);
            }
        },
        [&] {
            sum_got = 0;
            for (int i = 0; i < calls; ++i) {
                values_b[static_cast<std::size_t>(i) * 331 % values_b.size()] = i;
                expand(values_b, valid, -1, got);
                sum_got += static_cast<std::uint64_t>(got[static_cast<std::size_t>(i) * 977 % n]);
            }
        },
        [&] { return got == want && sum_got == sum_want; }, 9, 344);
    return tira::report(task, t, 26);
}

bool bench_decode() {
    const std::size_t n = std::size_t{1} << 16, dict = 4096;  // a dictionary of 16 KB: the L1 cache
    const int calls = 200;
    std::vector<std::uint32_t> codes;
    std::vector<float> quantity, price_a, price_b, want(n), got(n);
    std::uint64_t ok_want = 0, ok_got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            codes.resize(n);
            quantity.resize(n);
            price_a.resize(dict);
            for (auto& c : codes) c = static_cast<std::uint32_t>(rng() % dict);
            for (float& q : quantity) q = static_cast<float>(rng() % 100 + 1);
            for (float& p : price_a) p = static_cast<float>(rng() % 100000) / 100.0f;
            price_b = price_a;
        },
        [&] {
            ok_want = 0;
            for (int i = 0; i < calls; ++i) {
                price_a[static_cast<std::size_t>(i) * 331 % dict] = static_cast<float>(i);
                ok_want += baseline::decode(codes, quantity, price_a, want);
            }
        },
        [&] {
            ok_got = 0;
            for (int i = 0; i < calls; ++i) {
                price_b[static_cast<std::size_t>(i) * 331 % dict] = static_cast<float>(i);
                ok_got += decode(codes, quantity, price_b, got);
            }
        },
        [&] { return ok_got == ok_want && std::memcmp(got.data(), want.data(), n * sizeof(float)) == 0; }, 9, 345);
    return tira::report("task5 decode, gather", t, 1.6);
}

// The orders of tasks 6 and 8: 128 MB as structs, and your columns of them.
struct QueryInput {
    std::vector<Order> orders;
    Columns columns;
    std::int32_t first = 0, last = 0, max_quantity = 0;
    void make(std::uint64_t seed) {
        orders = make_orders(std::size_t{1} << 22, seed);
        columns = to_columns(orders);
        first = static_cast<std::int32_t>(seed % 200);
        last = first + 60 + static_cast<std::int32_t>((seed >> 8) % 100);
        max_quantity = 10 + static_cast<std::int32_t>((seed >> 16) % 30);
    }
};

bool bench_columns() {
    QueryInput in;
    std::int64_t want = 0, got = 0;
    auto t = tira::compare_fresh([&](std::uint64_t seed) { in.make(seed); },
                                 [&] { want = baseline::query(in.orders, in.first, in.last, in.max_quantity); },
                                 [&] { got = query(in.columns, in.first, in.last, in.max_quantity); }, [&] { return got == want; }, 7,
                                 346);
    return tira::report("task6 query on columns", t, 5.3);
}

bool bench_min_max() {
    const std::string_view task = "task7 min_max, std::simd";
    if (!has_std_simd()) return skipped("task7", "this compiler has no <simd> (use GCC 16)");
    const std::size_t n = 4096;  // 16 KB: the L1 cache
    const int calls = 4000;
    std::vector<float> a, b;
    double want = 0, got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a.resize(n);
            for (float& v : a) v = static_cast<float>(static_cast<int>(rng() % 2'000'001) - 1'000'000);
            b = a;
        },
        [&] {
            double s = 0;
            for (int i = 0; i < calls; ++i) {
                a[static_cast<std::size_t>(i) * 37 % n] = static_cast<float>(i * 1000 - 2'000'000);
                const MinMax r = baseline::min_max(a);
                s += static_cast<double>(r.min) + 2.0 * static_cast<double>(r.max);
            }
            want = s;
        },
        [&] {
            double s = 0;
            for (int i = 0; i < calls; ++i) {
                b[static_cast<std::size_t>(i) * 37 % n] = static_cast<float>(i * 1000 - 2'000'000);
                const MinMax r = min_max(b);
                s += static_cast<double>(r.min) + 2.0 * static_cast<double>(r.max);
            }
            got = s;
        },
        [&] { return got == want; }, 9, 347);
    return tira::report(task, t, 13);
}

bool bench_query_simd() {
    const std::string_view task = "task8 query, std::simd";
    if (!has_std_simd()) return skipped("task8", "this compiler has no <simd> (use GCC 16)");
    QueryInput in;
    std::int64_t want = 0, got = 0;
    auto t = tira::compare_fresh([&](std::uint64_t seed) { in.make(seed); },
                                 [&] { want = baseline::query(in.orders, in.first, in.last, in.max_quantity); },
                                 [&] { got = query_simd(in.columns, in.first, in.last, in.max_quantity); },
                                 [&] { return got == want; }, 7, 348);
    const bool ok = tira::report(task, t, 5.1);
    auto v = tira::compare([&] { tira::keep(query(in.columns, in.first, in.last, in.max_quantity)); },
                           [&] { tira::keep(query_simd(in.columns, in.first, in.last, in.max_quantity)); }, 7);
    std::println("      compared with your AVX2 query of task 6: {:.2f}x (no goal)", v.speedup());
    return ok;
}

}  // namespace

int main(int argc, char** argv) {
    tira::Benchmarks b{{{"task1", bench_popcount},
                        {"task2", bench_hex},
                        {"task3", bench_filter},
                        {"task4", bench_expand},
                        {"task5", bench_decode},
                        {"task6", bench_columns},
                        {"task7", bench_min_max},
                        {"task8", bench_query_simd}}};
    return b.run(argc, argv);
}
