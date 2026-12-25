// Tests for week 36. Run the tests of one task with: ./w36_test -tc="task3*"
// Task 8 uses threads: run its tests in the tsan preset too. One function of
// task 2 needs AVX-512. Without it, run the tests under Intel SDE:
//   sde64 -- ./w36_test -tc="task2*"
//
// Many arrays end directly before a page that the program cannot read or write
// (Guarded, below). A load or a store after the end stops the program, in each
// preset, also for the masked loads and stores that AddressSanitizer does not
// check.
#include <doctest/doctest.h>
#include <omp.h>
#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <bit>
#include <cstddef>
#include <limits>
#include <map>
#include <memory>
#include <new>
#include <optional>
#include <random>
#include <unordered_map>
#include <vector>

#include "baseline.hpp"
#include "tasks.hpp"

using namespace w36;

namespace {

// An array of n values whose last value is directly before a page without
// access. It converts to std::span like a std::vector.
template <class T>
class Guarded {
public:
    explicit Guarded(std::size_t n, T value = T{}) : n_(n) {
        const auto page = static_cast<std::size_t>(sysconf(_SC_PAGESIZE));
        bytes_ = (n * sizeof(T) + page - 1) / page * page + page;
        void* p = mmap(nullptr, bytes_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (p == MAP_FAILED) throw std::bad_alloc();
        base_ = static_cast<std::byte*>(p);
        if (mprotect(base_ + bytes_ - page, page, PROT_NONE) != 0) {
            munmap(base_, bytes_);
            throw std::bad_alloc();
        }
        const std::size_t byte_offset = bytes_ - page - n * sizeof(T);
        data_ = reinterpret_cast<T*>(base_ + byte_offset);
        std::uninitialized_fill_n(data_, n, value);
    }
    ~Guarded() { munmap(base_, bytes_); }
    Guarded(const Guarded&) = delete;
    Guarded& operator=(const Guarded&) = delete;

    std::size_t size() const { return n_; }
    T* data() { return data_; }
    const T* data() const { return data_; }
    T* begin() { return data_; }
    T* end() { return data_ + n_; }
    const T* begin() const { return data_; }
    const T* end() const { return data_ + n_; }
    T& operator[](std::size_t i) { return data_[i]; }

private:
    std::size_t n_, bytes_ = 0;
    std::byte* base_ = nullptr;
    T* data_ = nullptr;
};

template <class F>
void with_thread_counts(F f) {
    const int saved = omp_get_max_threads();
    for (int t : {1, 2, 3, 4, 7}) {
        omp_set_num_threads(t);
        CAPTURE(t);
        f();
    }
    omp_set_num_threads(saved);
}

constexpr std::int32_t lowest = std::numeric_limits<std::int32_t>::min();
constexpr std::int32_t highest = std::numeric_limits<std::int32_t>::max();

// The sizes of a batch: 0 ... 70, and some larger ones up to batch_size.
std::vector<std::size_t> batch_sizes() {
    std::vector<std::size_t> s;
    for (std::size_t n = 0; n <= 70; ++n) s.push_back(n);
    for (std::size_t n : {127, 128, 129, 1000, 2046, 2047, 2048}) s.push_back(n);
    return s;
}

struct Range {
    std::int32_t lo, hi;
};
const std::vector<Range> ranges = {{0, 5},   {-3, 4},          {5, 5},          {6, 2},         {lowest, highest},
                                   {lowest, lowest + 1}, {highest - 1, highest}, {lowest, 0}, {1, highest}, {-1, 0}};

std::vector<std::int32_t> column(std::size_t n, int kind, std::uint64_t seed) {
    Random rng(seed);
    std::vector<std::int32_t> c(n);
    for (auto& x : c) {
        const std::uint64_t r = rng();
        x = kind == 0 ? static_cast<std::int32_t>(r % 11) - 5                                   // small values
          : kind == 1 ? static_cast<std::int32_t>(static_cast<std::uint32_t>(r))                // all values
          : (r & 1 ? highest : lowest) + static_cast<std::int32_t>(r & 2 ? 0 : (r & 1 ? -1 : 1));  // the limits
    }
    return c;
}

using SelectFn = std::size_t (*)(std::span<const std::int32_t>, std::int32_t, std::int32_t, std::span<std::uint16_t>);

void check_select(SelectFn select) {
    for (int kind = 0; kind < 3; ++kind) {
        for (std::size_t n : batch_sizes()) {
            const std::vector<std::int32_t> values = column(n, kind, 361 + n);
            Guarded<std::int32_t> col(n);
            std::ranges::copy(values, col.begin());
            for (const Range& r : ranges) {
                CAPTURE(kind);
                CAPTURE(n);
                CAPTURE(r.lo);
                CAPTURE(r.hi);
                Guarded<std::uint16_t> sel(n, 0xFFFF);
                std::vector<std::uint16_t> want;
                for (std::size_t i = 0; i < n; ++i)
                    if (values[i] >= r.lo && values[i] < r.hi) want.push_back(static_cast<std::uint16_t>(i));
                const std::size_t k = select(col, r.lo, r.hi, sel);
                REQUIRE(k == want.size());
                CHECK(std::ranges::equal(std::span(sel.data(), k), want));
            }
        }
    }
}

}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: select_range") { check_select(select_range); }

TEST_CASE("task1: refine_range, also in place") {
    std::mt19937_64 rng(3612);
    for (int kind = 0; kind < 3; ++kind) {
        for (std::size_t n : batch_sizes()) {
            const std::vector<std::int32_t> values = column(n, kind, 3612 + n);
            Guarded<std::int32_t> col(n);
            std::ranges::copy(values, col.begin());
            for (const Range& r : ranges) {
                for (int density : {0, 1, 2, 3}) {  // which rows are in the selection vector: none, some, half, all
                    CAPTURE(kind);
                    CAPTURE(n);
                    CAPTURE(r.lo);
                    CAPTURE(r.hi);
                    CAPTURE(density);
                    std::vector<std::uint16_t> in;
                    for (std::size_t i = 0; i < n; ++i)
                        if (density == 3 || (density > 0 && rng() % (density == 1 ? 7 : 2) == 0)) in.push_back(static_cast<std::uint16_t>(i));
                    std::vector<std::uint16_t> want;
                    for (const std::uint16_t row : in)
                        if (values[row] >= r.lo && values[row] < r.hi) want.push_back(row);

                    Guarded<std::uint16_t> sel_in(in.size()), out(in.size(), 0xFFFF);
                    std::ranges::copy(in, sel_in.begin());
                    std::size_t k = refine_range(col, sel_in, r.lo, r.hi, out);
                    REQUIRE(k == want.size());
                    CHECK(std::ranges::equal(std::span(out.data(), k), want));

                    k = refine_range(col, sel_in, r.lo, r.hi, sel_in);  // in place
                    REQUIRE(k == want.size());
                    CHECK(std::ranges::equal(std::span(sel_in.data(), k), want));
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Task 2

TEST_CASE("task2: select_range_avx512") {
    if (!has_avx512()) {
        MESSAGE("SKIPPED: no AVX-512 on this CPU. Run under Intel SDE: sde64 -- ./w36_test -tc=\"task2*\"");
        return;
    }
    check_select(select_range_avx512);
}

TEST_CASE("task2: select_range_avx2") { check_select(select_range_avx2); }

// ---------------------------------------------------------------- Task 3

namespace {
struct NullInput {
    std::vector<std::int32_t> a, b;
    std::vector<std::uint8_t> a_valid, b_valid;
};

// kind 0: small values. kind 1: overflows only in null rows. kind 2: an
// overflow in a valid row. density: the share of valid rows (0, 1, 2, 3 = none,
// one in 10, half, all).
NullInput make_nulls(std::size_t n, int kind, int density, std::uint64_t seed) {
    Random rng(seed);
    NullInput in;
    in.a.resize(n);
    in.b.resize(n);
    in.a_valid.assign(bitmap_bytes(n), 0);
    in.b_valid.assign(bitmap_bytes(n), 0);
    for (std::size_t i = 0; i < n; ++i) {
        const auto set = [&](std::vector<std::uint8_t>& bits) {
            const bool on = density == 3 || (density == 1 && rng() % 10 == 0) || (density == 2 && rng() % 2 == 0);
            if (on) bits[i / 8] = static_cast<std::uint8_t>(bits[i / 8] | 1u << (i % 8));
        };
        set(in.a_valid);
        set(in.b_valid);
        const bool valid = is_valid(in.a_valid, i) && is_valid(in.b_valid, i);
        in.a[i] = static_cast<std::int32_t>(rng() % 2001) - 1000;
        in.b[i] = static_cast<std::int32_t>(rng() % 2001) - 1000;
        if (!valid && kind >= 1) {  // null rows: values that overflow
            in.a[i] = (rng() & 1) ? highest : lowest;
            in.b[i] = in.a[i] > 0 ? 1 + static_cast<std::int32_t>(rng() % 100) : -1 - static_cast<std::int32_t>(rng() % 100);
        }
    }
    // The bits after the last row are not 0 in the inputs: Arrow does not promise it.
    if (n % 8 != 0) {
        in.a_valid.back() = static_cast<std::uint8_t>(in.a_valid.back() | (0xFF << (n % 8)));
        in.b_valid.back() = static_cast<std::uint8_t>(in.b_valid.back() | (0xFF << (n % 8)));
    }
    if (kind == 2) {  // one valid row that overflows, if there is one
        for (std::size_t i = n; i-- > 0;) {
            if (is_valid(in.a_valid, i) && is_valid(in.b_valid, i)) {
                in.a[i] = (i % 2) ? highest : lowest;
                in.b[i] = (i % 2) ? 1 : -1;
                break;
            }
        }
    }
    return in;
}
}  // namespace

TEST_CASE("task3: add_checked") {
    for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{7}, std::size_t{8}, std::size_t{9}, std::size_t{15},
                          std::size_t{16}, std::size_t{17}, std::size_t{31}, std::size_t{33}, std::size_t{64}, std::size_t{65},
                          std::size_t{70}, std::size_t{1000}, std::size_t{4099}, std::size_t{100003}}) {
        for (int kind = 0; kind < 3; ++kind) {
            for (int density = 0; density < 4; ++density) {
                CAPTURE(n);
                CAPTURE(kind);
                CAPTURE(density);
                const NullInput in = make_nulls(n, kind, density, 363 + n * 13 + kind * 4 + density);
                Guarded<std::int32_t> a(n), b(n), out(n);
                Guarded<std::uint8_t> av(in.a_valid.size()), bv(in.b_valid.size()), ov(in.a_valid.size(), 0xAA);
                std::ranges::copy(in.a, a.begin());
                std::ranges::copy(in.b, b.begin());
                std::ranges::copy(in.a_valid, av.begin());
                std::ranges::copy(in.b_valid, bv.begin());
                std::vector<std::int32_t> want(n);
                std::vector<std::uint8_t> want_valid(in.a_valid.size());
                const bool ok = baseline::add_checked(in.a, in.a_valid, in.b, in.b_valid, want, want_valid);
                REQUIRE(add_checked(a, av, b, bv, out, ov) == ok);
                if (!ok) continue;
                CHECK(std::ranges::equal(ov, want_valid));  // also the bits after the last row: 0
                for (std::size_t i = 0; i < n; ++i)
                    if (is_valid(want_valid, i)) REQUIRE(out[i] == want[i]);
                CHECK(std::ranges::equal(a, in.a));  // the inputs do not change
            }
        }
    }
}

// ---------------------------------------------------------------- Task 4

namespace {
std::vector<std::uint64_t> make_keys(std::size_t n, int kind, std::uint64_t seed) {
    Random rng(seed);
    std::vector<std::uint64_t> k(n);
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint64_t r = rng();
        switch (kind) {
            case 0: k[i] = r % 1000; break;                          // few groups
            case 1: k[i] = r; break;                                 // each key new
            case 2: k[i] = (r % 5000) << 32; break;                  // only the high bits differ
            case 3: k[i] = (r % 3000) << 20; break;                  // multiples of 2^20
            case 4: k[i] = 42; break;                                // one group
            case 5: k[i] = i; break;                                 // 0, 1, 2, ...
            default: k[i] = (r & 1) ? ~std::uint64_t{0} : 0; break;  // the two limits
        }
    }
    return k;
}
}  // namespace

TEST_CASE("task4: GroupTable numbers the groups in the sequence of their first keys") {
    for (int kind = 0; kind <= 6; ++kind) {
        for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{100}, std::size_t{5000}, std::size_t{300000}}) {
            CAPTURE(kind);
            CAPTURE(n);
            const std::vector<std::uint64_t> keys = make_keys(n, kind, 364 + n);
            std::unordered_map<std::uint64_t, std::uint32_t> want;
            std::vector<std::uint64_t> want_keys;
            for (const std::uint64_t k : keys)
                if (want.try_emplace(k, static_cast<std::uint32_t>(want_keys.size())).second) want_keys.push_back(k);

            for (std::size_t expected : {std::size_t{1}, std::size_t{1024}}) {
                CAPTURE(expected);
                GroupTable table(expected);  // the table must grow
                std::mt19937_64 rng(n + expected);
                bool ok = true;
                for (std::size_t start = 0; start < n;) {
                    const std::size_t len = std::min<std::size_t>(n - start, rng() % (batch_size + 1));  // batches of 0 ... 2048 keys
                    Guarded<std::uint64_t> batch(len);
                    Guarded<std::uint32_t> ids(len, 0xFFFF'FFFF);
                    std::copy_n(keys.begin() + static_cast<std::ptrdiff_t>(start), len, batch.begin());
                    table.find_or_insert(batch, ids);
                    for (std::size_t i = 0; i < len; ++i) ok = ok && ids[i] == want[batch[i]];
                    start += len;
                }
                CHECK(ok);
                REQUIRE(table.size() == want_keys.size());
                for (std::size_t g = 0; g < want_keys.size(); ++g) REQUIRE(table.key(static_cast<std::uint32_t>(g)) == want_keys[g]);
            }
        }
    }
}

// ---------------------------------------------------------------- Task 5

namespace {
struct Domain {
    Stats a, b;
};
// Ranges of a and b: one value, small, negative, at the limits of an int, and
// the largest product that the engine allows (256 x 256 = 65536).
const std::vector<Domain> domains = {{{5, 5}, {0, 0}},       {{0, 6}, {1000, 1099}},         {{-3, 3}, {-50, -40}},
                                     {{0, 255}, {0, 255}},   {{highest - 3, highest}, {lowest, lowest + 5}},
                                     {{lowest, lowest}, {highest - 200, highest}}, {{-1, 0}, {0, 32767}}};

std::vector<std::int32_t> values_in(Stats s, std::size_t n, Random& rng, bool sparse) {
    const std::uint64_t width = static_cast<std::uint64_t>(static_cast<std::int64_t>(s.max) - s.min) + 1;
    std::vector<std::int32_t> v(n);
    for (auto& x : v) {
        const std::uint64_t offset = sparse ? rng.below(std::min<std::uint64_t>(width, 3)) * (width - 1) / 2 : rng.below(width);
        x = static_cast<std::int32_t>(static_cast<std::int64_t>(s.min) + static_cast<std::int64_t>(offset));
    }
    return v;
}
}  // namespace

TEST_CASE("task5: perfect_group_by with correct statistics") {
    for (const Domain& d : domains) {
        for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{7}, std::size_t{2047}, std::size_t{2048}, std::size_t{2049},
                              std::size_t{100003}}) {
            for (bool sparse : {false, true}) {  // sparse: only a few values of each range occur
                CAPTURE(d.a.min);
                CAPTURE(d.a.max);
                CAPTURE(d.b.min);
                CAPTURE(d.b.max);
                CAPTURE(n);
                CAPTURE(sparse);
                Random rng(365 + n);
                const std::vector<std::int32_t> av = values_in(d.a, n, rng, sparse), bv = values_in(d.b, n, rng, sparse);
                Guarded<std::int32_t> a(n), b(n), v(n);
                std::ranges::copy(av, a.begin());
                std::ranges::copy(bv, b.begin());
                for (auto& x : v) x = static_cast<std::int32_t>(rng() % 2'000'001) - 1'000'000;
                const std::vector<Group2> want = baseline::group_by2(a, b, v);
                const std::optional<std::vector<Group2>> got = perfect_group_by(a, d.a, b, d.b, v);
                REQUIRE(got.has_value());
                CHECK(*got == want);
            }
        }
    }
}

TEST_CASE("task5: perfect_group_by with wrong statistics") {
    for (const Domain& d : domains) {
        for (std::size_t n : {std::size_t{1}, std::size_t{9}, std::size_t{2048}, std::size_t{5000}}) {
            for (std::size_t where : {std::size_t{0}, n / 2, n - 1}) {
                for (int which = 0; which < 4; ++which) {  // a too small, a too large, b too small, b too large
                    CAPTURE(d.a.min);
                    CAPTURE(d.a.max);
                    CAPTURE(d.b.min);
                    CAPTURE(d.b.max);
                    CAPTURE(n);
                    CAPTURE(where);
                    CAPTURE(which);
                    const Stats& s = which < 2 ? d.a : d.b;
                    if ((which % 2 == 0 && s.min == lowest) || (which % 2 == 1 && s.max == highest)) continue;  // no value outside
                    Random rng(3651 + n + where);
                    Guarded<std::int32_t> a(n), b(n), v(n, 1);
                    std::ranges::copy(values_in(d.a, n, rng, false), a.begin());
                    std::ranges::copy(values_in(d.b, n, rng, false), b.begin());
                    const std::int32_t outside = which % 2 == 0 ? (rng() & 1 ? s.min - 1 : lowest) : (rng() & 1 ? s.max + 1 : highest);
                    (which < 2 ? a : b)[where] = outside;
                    CHECK_FALSE(perfect_group_by(a, d.a, b, d.b, v).has_value());
                }
            }
        }
    }
}

// ---------------------------------------------------------------- Tasks 6 and 7

namespace {
using JoinFn = std::size_t (*)(std::span<const std::uint64_t>, std::span<const std::uint64_t>, std::span<std::uint32_t>,
                               std::span<std::uint32_t>);

// Unique build keys, and probe keys of which some are in the build side.
void make_join(std::size_t build, std::size_t probe, int kind, std::uint64_t seed, std::vector<std::uint64_t>& b,
               std::vector<std::uint64_t>& p) {
    Random rng(seed);
    b.clear();
    std::unordered_map<std::uint64_t, bool> seen;
    while (b.size() < build) {
        const std::uint64_t r = rng();
        const std::uint64_t key = kind == 0 ? r : kind == 1 ? (r % (4 * build + 10)) << 32 : kind == 2 ? r % (3 * build + 10) : (r & 1 ? ~((r >> 1) % 50) : (r >> 1) % 50);
        if (kind == 3 && b.size() >= 100) break;  // only 100 different keys near 0 and near the largest value
        if (seen.emplace(key, true).second) b.push_back(key);
    }
    p.resize(probe);
    for (auto& key : p) {
        const std::uint64_t r = rng();
        key = (!b.empty() && r % 4 != 0) ? b[rng() % b.size()] : (kind == 1 ? (r % (8 * build + 10)) << 32 : kind == 3 ? ~(r % 120) : r);
    }
}

void check_join(JoinFn join, bool probe_order) {
    for (int kind = 0; kind < 4; ++kind) {
        for (std::size_t build : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{7}, std::size_t{64}, std::size_t{1000},
                                  std::size_t{20000}, std::size_t{300000}}) {
            for (std::size_t probe : {std::size_t{0}, std::size_t{1}, std::size_t{9}, std::size_t{100}, std::size_t{5003}, std::size_t{400000}}) {
                CAPTURE(kind);
                CAPTURE(build);
                CAPTURE(probe);
                std::vector<std::uint64_t> b, p;
                make_join(build, probe, kind, 366 + build * 7 + probe, b, p);
                Guarded<std::uint64_t> bk(b.size()), pk(p.size());
                std::ranges::copy(b, bk.begin());
                std::ranges::copy(p, pk.begin());
                Guarded<std::uint32_t> pr(p.size()), br(p.size());
                std::vector<std::uint32_t> want_p(p.size()), want_b(p.size());
                const std::size_t want = baseline::hash_join(b, p, want_p, want_b);
                const std::size_t k = join(bk, pk, pr, br);
                REQUIRE(k == want);
                std::vector<std::pair<std::uint32_t, std::uint32_t>> got_pairs(k), want_pairs(k);
                for (std::size_t i = 0; i < k; ++i) got_pairs[i] = {pr[i], br[i]}, want_pairs[i] = {want_p[i], want_b[i]};
                if (!probe_order) std::ranges::sort(got_pairs);
                CHECK(got_pairs == want_pairs);
            }
        }
    }
}
}  // namespace

TEST_CASE("task6: hash_join, matches in the sequence of the probe rows") { check_join(hash_join, true); }

TEST_CASE("task7: radix_join") { check_join(radix_join, false); }

// ---------------------------------------------------------------- Task 8

TEST_CASE("task8: parallel_group_by") {
    with_thread_counts([] {
        for (int kind : {0, 1, 2, 4, 6}) {
            for (std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{100}, std::size_t{2047}, std::size_t{2048}, std::size_t{2049},
                                  std::size_t{100003}}) {
                for (Range r : {Range{0, 100}, Range{0, 0}, Range{20, 60}, Range{lowest, highest}}) {
                    CAPTURE(kind);
                    CAPTURE(n);
                    CAPTURE(r.lo);
                    CAPTURE(r.hi);
                    Random rng(368 + n);
                    const std::vector<std::uint64_t> keys = make_keys(n, kind, 368 + n);
                    std::vector<std::int32_t> values(n), f(n);
                    for (std::size_t i = 0; i < n; ++i) {
                        values[i] = static_cast<std::int32_t>(rng() % 2001) - 1000;
                        f[i] = static_cast<std::int32_t>(rng() % 100);
                    }
                    std::vector<Group> want = baseline::group_by(keys, values, f, r.lo, r.hi);
                    std::vector<Group> got = parallel_group_by(keys, values, f, r.lo, r.hi);
                    std::ranges::sort(want, {}, &Group::key);
                    std::ranges::sort(got, {}, &Group::key);
                    CHECK(got == want);
                }
            }
        }
    });
}

TEST_CASE("task8: parallel_group_by of a large table") {
    with_thread_counts([] {
        const std::size_t n = (std::size_t{1} << 20) + 3;
        Random rng(3681);
        const std::vector<std::uint64_t> keys = make_keys(n, 0, 3681);
        std::vector<std::int32_t> values(n), f(n);
        for (std::size_t i = 0; i < n; ++i) {
            values[i] = static_cast<std::int32_t>(rng() % 2001) - 1000;
            f[i] = static_cast<std::int32_t>(i < n / 3 ? rng() % 10 : rng() % 100);  // more rows pass in the first third
        }
        std::vector<Group> want = baseline::group_by(keys, values, f, 0, 10);
        std::vector<Group> got = parallel_group_by(keys, values, f, 0, 10);
        std::ranges::sort(want, {}, &Group::key);
        std::ranges::sort(got, {}, &Group::key);
        CHECK(got == want);
    });
}
