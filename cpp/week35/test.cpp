// Tests for week 35. Run the tests of one task with: ./w35_test -tc="task3*"
// Tasks 2 and 7 use threads: run their tests in the tsan preset too. The second
// function of task 5 needs AVX-512. Without it, run the tests under Intel SDE:
//   sde64 -- ./w35_test -tc="task5*"
//
// Many arrays end directly before a page that the program cannot read or write
// (Guarded, below). A load or a store after the end stops the program, in each
// preset. AddressSanitizer alone does not find it: GCC 16.2 does not check
// masked loads and stores (week 34).
#include <doctest/doctest.h>
#include <omp.h>
#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <bit>
#include <chrono>
#include <cmath>
#include <cstddef>
#include <functional>
#include <limits>
#include <memory>
#include <new>
#include <numeric>
#include <random>
#include <vector>

#include "data.hpp"
#include "tasks.hpp"

using namespace w35;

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

// 0 ... 70, and some larger sizes that are not multiples of a register.
std::vector<std::size_t> sizes() {
    std::vector<std::size_t> s;
    for (std::size_t n = 0; n <= 70; ++n) s.push_back(n);
    for (std::size_t n : {127, 128, 129, 255, 256, 257, 1000, 4099, 100003}) s.push_back(n);
    return s;
}

// Runs f one time with each of these numbers of OpenMP threads.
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

// ---------------------------------------------------------------- Tasks 1 and 2

// The keys of the tests of the radix sorts. Some of them make passes of the
// sort unnecessary, and some use the highest bits.
enum class Keys { random, low_byte, high_byte, middle_bytes, equal, sorted, reversed, extremes, few };
constexpr Keys all_keys[] = {Keys::random, Keys::low_byte, Keys::high_byte, Keys::middle_bytes, Keys::equal,
                             Keys::sorted, Keys::reversed, Keys::extremes,  Keys::few};

// n items whose values are 0, 1, 2, ...: then a test can see if the sort is stable.
void fill_items(std::span<Item> items, Keys k, std::uint64_t seed) {
    Random rng(seed);
    const std::size_t n = items.size();
    for (std::size_t i = 0; i < n; ++i) {
        const auto r = static_cast<std::uint32_t>(rng());
        std::uint32_t key = r;
        switch (k) {
            case Keys::random: break;
            case Keys::low_byte: key = r & 0xFF; break;
            case Keys::high_byte: key = r & 0xFF00'0000u; break;
            case Keys::middle_bytes: key = r & 0x00FF'FF00u; break;
            case Keys::equal: key = 0xC0FF'EE00u; break;
            case Keys::sorted: key = static_cast<std::uint32_t>(i * 37); break;
            case Keys::reversed: key = static_cast<std::uint32_t>((n - i) * 37); break;
            case Keys::extremes: key = (r & 1) ? 0xFFFF'FFFFu : 0; break;
            case Keys::few: key = (r % 3) * 0x0101'0101u; break;
        }
        items[i] = {key, static_cast<std::uint32_t>(i)};
    }
}

using RadixFn = void (*)(std::span<Item>, std::span<Item>);

void check_radix(RadixFn sort, std::size_t n, Keys k, std::uint64_t seed, std::size_t extra_scratch = 0) {
    CAPTURE(n);
    CAPTURE(static_cast<int>(k));
    Guarded<Item> items(n);
    Guarded<Item> scratch(n + extra_scratch, Item{0xDEAD'BEEF, 0xDEAD'BEEF});
    fill_items(items, k, seed);
    std::vector<Item> want(items.begin(), items.end());
    std::ranges::stable_sort(want, {}, &Item::key);

    sort(items, scratch);
    CHECK(std::ranges::equal(items, want));
}

// ---------------------------------------------------------------- Tasks 4 and 5

std::vector<std::int32_t> pivots_for(std::span<const std::int32_t> v, std::mt19937_64& rng) {
    std::vector<std::int32_t> p = {lowest, highest, 0, -1, lowest + 1};
    if (!v.empty()) {
        p.push_back(v[rng() % v.size()]);  // a value of the array
        std::vector<std::int32_t> s(v.begin(), v.end());
        std::ranges::nth_element(s, s.begin() + static_cast<std::ptrdiff_t>(s.size() / 2));
        p.push_back(s[s.size() / 2]);  // the median: half of the values are small
    }
    return p;
}

// Checks that `got` is a partition of `in` at pivot with k small values.
void check_partition(std::span<const std::int32_t> in, std::span<const std::int32_t> got, std::int32_t pivot, std::size_t k) {
    const auto small = static_cast<std::size_t>(std::ranges::count_if(in, [&](std::int32_t x) { return x < pivot; }));
    REQUIRE(k == small);
    CHECK(std::ranges::all_of(got.first(k), [&](std::int32_t x) { return x < pivot; }));
    CHECK(std::ranges::all_of(got.subspan(k), [&](std::int32_t x) { return x >= pivot; }));
    std::vector<std::int32_t> a(in.begin(), in.end()), b(got.begin(), got.end());
    std::ranges::sort(a);
    std::ranges::sort(b);
    CHECK(a == b);  // the same values
}

}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: radix_sort sorts and is stable") {
    for (Keys k : all_keys)
        for (std::size_t n : sizes()) check_radix(radix_sort, n, k, 351 + n);
}

TEST_CASE("task1: radix_sort of a large array, and more scratch than needed") {
    check_radix(radix_sort, (std::size_t{1} << 20) + 3, Keys::random, 3511);
    check_radix(radix_sort, (std::size_t{1} << 20) + 3, Keys::middle_bytes, 3512);
    check_radix(radix_sort, 1000, Keys::random, 3513, 77);
}

// ---------------------------------------------------------------- Task 2

TEST_CASE("task2: parallel_radix_sort sorts and is stable") {
    with_thread_counts([] {
        for (Keys k : all_keys)
            for (std::size_t n : sizes()) check_radix(parallel_radix_sort, n, k, 352 + n);
    });
}

TEST_CASE("task2: parallel_radix_sort of a large array") {
    with_thread_counts([] {
        check_radix(parallel_radix_sort, (std::size_t{1} << 20) + 3, Keys::random, 3521);
        check_radix(parallel_radix_sort, (std::size_t{1} << 19) + 1, Keys::high_byte, 3522);
        check_radix(parallel_radix_sort, 1000, Keys::random, 3523, 77);
    });
}

// ---------------------------------------------------------------- Task 3

TEST_CASE("task3: sort16 sorts all inputs of zeros and ones (the 0-1 principle)") {
    // A network of compare-exchange steps sorts each input if it sorts each
    // input of zeros and ones (Knuth, The Art of Computer Programming 3, 5.3.4).
    for (std::size_t n = 0; n <= 16; ++n) {
        CAPTURE(n);
        Guarded<std::int32_t> v(n);
        bool ok = true;
        for (std::uint32_t bits = 0; bits < (1u << n); ++bits) {
            for (std::size_t i = 0; i < n; ++i) v[i] = (bits >> i & 1) ? highest : lowest;
            sort16(v);
            const auto ones = static_cast<std::size_t>(std::popcount(bits));
            for (std::size_t i = 0; i < n; ++i) ok = ok && v[i] == (i < n - ones ? lowest : highest);
        }
        CHECK(ok);
    }
}

TEST_CASE("task3: sort16 of random values") {
    std::mt19937_64 rng(353);
    for (std::size_t n = 0; n <= 16; ++n) {
        CAPTURE(n);
        // A value before the array: the function must not write it.
        Guarded<std::int32_t> mem(n + 1);
        const std::span<std::int32_t> v(mem.data() + 1, n);
        for (int round = 0; round < 2000; ++round) {
            const int kind = round % 4;
            for (auto& x : v) {
                const auto r = rng();
                x = kind == 0 ? static_cast<std::int32_t>(r) : kind == 1 ? static_cast<std::int32_t>(r % 5) - 2
                  : kind == 2 ? (r & 1 ? highest : lowest) : highest - 2 + static_cast<std::int32_t>(r % 3);
            }
            mem[0] = 12345;
            std::vector<std::int32_t> want(v.begin(), v.end());
            std::ranges::sort(want);
            sort16(v);
            REQUIRE(std::ranges::equal(v, want));
            REQUIRE(mem[0] == 12345);
        }
    }
}

// ---------------------------------------------------------------- Task 4

TEST_CASE("task4: partition_copy") {
    std::mt19937_64 rng(354);
    for (Pattern p : {Pattern::random, Pattern::equal, Pattern::few, Pattern::sorted, Pattern::reversed}) {
        for (std::size_t n : sizes()) {
            CAPTURE(n);
            CAPTURE(name(p));
            const std::vector<std::int32_t> values = make_ints(n, p, 354 + n);
            Guarded<std::int32_t> in(n);
            std::ranges::copy(values, in.begin());
            for (const std::int32_t pivot : pivots_for(values, rng)) {
                CAPTURE(pivot);
                Guarded<std::int32_t> out(n, 0x5A5A5A5A);
                const std::size_t k = partition_copy(in, pivot, out);
                check_partition(values, out, pivot, k);
                CHECK(std::ranges::equal(in, values));  // the input does not change
            }
        }
    }
}

// ---------------------------------------------------------------- Task 5

namespace {
using PartitionFn = std::size_t (*)(std::span<std::int32_t>, std::int32_t);

void check_partition_in_place(PartitionFn partition_fn) {
    std::mt19937_64 rng(355);
    for (Pattern p : {Pattern::random, Pattern::equal, Pattern::few, Pattern::sorted, Pattern::reversed, Pattern::organ_pipe}) {
        for (std::size_t n : sizes()) {
            CAPTURE(n);
            CAPTURE(name(p));
            const std::vector<std::int32_t> values = make_ints(n, p, 355 + n);
            for (const std::int32_t pivot : pivots_for(values, rng)) {
                CAPTURE(pivot);
                Guarded<std::int32_t> mem(n + 1);  // mem[0] is before the array: it must not change
                mem[0] = 777;
                const std::span<std::int32_t> v(mem.data() + 1, n);
                std::ranges::copy(values, v.begin());
                const std::size_t k = partition_fn(v, pivot);
                check_partition(values, v, pivot, k);
                CHECK(mem[0] == 777);
            }
        }
    }
}
}  // namespace

TEST_CASE("task5: partition in place with AVX2") { check_partition_in_place(partition); }

TEST_CASE("task5: partition in place with AVX-512") {
    if (!has_avx512()) {
        MESSAGE("SKIPPED: no AVX-512 on this CPU. Run under Intel SDE: sde64 -- ./w35_test -tc=\"task5*\"");
        return;
    }
    check_partition_in_place(partition_avx512);
}

// ---------------------------------------------------------------- Task 6

TEST_CASE("task6: quick_sort of all patterns") {
    for (Pattern p : all_patterns) {
        for (std::size_t n : sizes()) {
            CAPTURE(n);
            CAPTURE(name(p));
            std::vector<std::int32_t> want = make_ints(n, p, 356 + n);
            Guarded<std::int32_t> v(n);
            std::ranges::copy(want, v.begin());
            std::ranges::sort(want);
            quick_sort(v);
            CHECK(std::ranges::equal(v, want));
        }
    }
}

// Some of these inputs make a simple quicksort quadratic. The limit is relative to
// std::ranges::sort in the same build: a limit in seconds fails on a busy machine.
TEST_CASE("task6: quick_sort of large inputs, also those that make a quicksort slow") {
    using clock = std::chrono::steady_clock;
#ifdef __OPTIMIZE__
    constexpr std::size_t large = std::size_t{1} << 20;
#else
    constexpr std::size_t large = std::size_t{1} << 17;  // the debug build is slow
#endif
    for (Pattern p : all_patterns) {
        CAPTURE(name(p));
        for (std::size_t n : {large / 4, large + 1}) {
            CAPTURE(n);
            std::vector<std::int32_t> v = make_ints(n, p, 3561);
            std::vector<std::int32_t> want = v;
            const auto start = clock::now();
            std::ranges::sort(want);
            const auto middle = clock::now();
            quick_sort(v);
            const auto end = clock::now();
            CHECK(v == want);
            const bool fast_enough = end - middle < 50 * (middle - start) + std::chrono::milliseconds(500);
            REQUIRE(fast_enough);  // if this fails, quick_sort needs quadratic time for this pattern
        }
    }
}

// ---------------------------------------------------------------- Task 7

namespace {
std::vector<double> make_doubles(std::size_t n, int kind, std::uint64_t seed) {
    Random rng(seed);
    std::vector<double> v(n);
    constexpr double inf = std::numeric_limits<double>::infinity();
    const double special[] = {0.0, -0.0, inf, -inf, std::numeric_limits<double>::denorm_min(), -std::numeric_limits<double>::max(),
                              std::numeric_limits<double>::max(), 1.0, -1.0};
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint64_t r = rng();
        switch (kind) {
            case 0: v[i] = static_cast<double>(static_cast<std::int64_t>(r)) * 1e-9; break;  // random
            case 1: v[i] = 2.5; break;                                                      // all equal
            case 2: v[i] = static_cast<double>(r % 3); break;                               // few
            case 3: v[i] = static_cast<double>(i); break;                                   // sorted
            case 4: v[i] = -static_cast<double>(i); break;                                  // reversed
            case 5: v[i] = special[r % std::size(special)]; break;                          // zeros, infinities, limits
            default: v[i] = std::ldexp(static_cast<double>(r >> 11), static_cast<int>(r % 200) - 100); break;  // a large range
        }
    }
    return v;
}
}  // namespace

TEST_CASE("task7: parallel_sort") {
    with_thread_counts([] {
        for (int kind = 0; kind <= 6; ++kind) {
            for (std::size_t n : sizes()) {
                CAPTURE(kind);
                CAPTURE(n);
                std::vector<double> want = make_doubles(n, kind, 357 + n);
                Guarded<double> v(n), scratch(n);
                std::ranges::copy(want, v.begin());
                std::ranges::sort(want);
                parallel_sort(v, scratch);
                CHECK(std::ranges::equal(v, want));  // -0.0 == 0.0: their sequence can be any
            }
        }
    });
}

TEST_CASE("task7: parallel_sort of a large array") {
    with_thread_counts([] {
        for (int kind : {0, 1, 2, 6}) {
            CAPTURE(kind);
            const std::size_t n = (std::size_t{1} << 20) + 5;
            std::vector<double> v = make_doubles(n, kind, 3571), want = v, scratch(n + 3);
            std::ranges::sort(want);
            parallel_sort(v, scratch);
            CHECK(v == want);
        }
    });
}

// ---------------------------------------------------------------- Task 8

namespace {
// k sorted runs, each in its own Guarded array: a read after the end of a run
// stops the program.
struct Runs {
    std::vector<std::unique_ptr<Guarded<std::uint64_t>>> data;
    std::vector<std::span<const std::uint64_t>> spans;
    std::vector<std::uint64_t> all;  // all values, sorted
};

Runs make_runs(std::size_t k, std::size_t average, int kind, std::uint64_t seed) {
    Random rng(seed);
    Runs r;
    for (std::size_t i = 0; i < k; ++i) {
        const std::size_t len = average == 0 ? 0 : static_cast<std::size_t>(rng.below(2 * average + 1));
        auto run = std::make_unique<Guarded<std::uint64_t>>(len);
        for (auto& x : *run) {
            const std::uint64_t v = rng();
            x = kind == 0 ? v : kind == 1 ? v % 10 : kind == 2 ? (v & 1 ? ~std::uint64_t{0} : 0) : ~std::uint64_t{0} - v % 3;
        }
        std::sort(run->begin(), run->end());
        r.all.insert(r.all.end(), run->begin(), run->end());
        r.spans.emplace_back(run->data(), run->size());
        r.data.push_back(std::move(run));
    }
    std::ranges::sort(r.all);
    return r;
}
}  // namespace

TEST_CASE("task8: merge_runs") {
    for (std::size_t k : {0, 1, 2, 3, 5, 8, 9, 31, 64, 255, 256, 257, 1000}) {
        for (std::size_t average : {0, 1, 3, 50}) {
            for (int kind = 0; kind <= 3; ++kind) {
                CAPTURE(k);
                CAPTURE(average);
                CAPTURE(kind);  // 0: random, 1: many duplicates, 2: 0 and the largest value, 3: near the largest value
                const Runs r = make_runs(k, average, kind, 358 + k * 10 + average);
                Guarded<std::uint64_t> out(r.all.size(), 0x1234);
                merge_runs(r.spans, out);
                CHECK(std::ranges::equal(out, r.all));
            }
        }
    }
}

TEST_CASE("task8: merge_runs with runs of very different sizes") {
    Random rng(3581);
    std::vector<std::vector<std::uint64_t>> runs(40);
    std::vector<std::uint64_t> all;
    for (std::size_t i = 0; i < runs.size(); ++i) {
        runs[i].resize(i % 7 == 0 ? 20000 : i % 5);
        for (auto& x : runs[i]) x = rng() >> (i % 3) * 20;
        std::ranges::sort(runs[i]);
        all.insert(all.end(), runs[i].begin(), runs[i].end());
    }
    std::ranges::sort(all);
    const std::vector<std::span<const std::uint64_t>> spans(runs.begin(), runs.end());
    std::vector<std::uint64_t> out(all.size());
    merge_runs(spans, out);
    CHECK(out == all);
}
