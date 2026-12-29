// Speed goals for week 36. Run in the release build: ./w36_bench [task]
// Task 8 uses OMP_NUM_THREADS threads (the grader uses 4). The first goal of task
// 2 needs AVX-512: it is the goal of the AVX2 version until the course machine
// measures it. The other goals were
// calibrated with GCC 16.2 on the machine of chapter 36 (cpp/CALIBRATION.md).
// Calibrate them again on the course machine.
#include <omp.h>

#include <algorithm>
#include <array>
#include <cstring>
#include <optional>
#include <string_view>
#include <vector>

#include "baseline.hpp"
#include "engines.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w36;

namespace {

constexpr std::size_t million4 = std::size_t{1} << 22;

// Each predicate keeps about half of the rows: the worst case for a branch.
Query half_query(std::uint64_t seed) {
    const auto d = static_cast<std::int32_t>(seed % 1278);
    return {.day_lo = d, .day_hi = d + 1278, .quantity_lo = 1, .quantity_hi = 26, .discount_lo = 0, .discount_hi = 5};
}

template <class F>
double median_ms(int runs, F&& f) {
    std::vector<double> t;
    for (int r = 0; r < runs; ++r) t.push_back(tira::seconds(f));
    std::ranges::sort(t);
    return t[t.size() / 2] * 1e3;
}

bool bench_pipeline() {
    Sales t;
    Query q{};
    std::int64_t want = 0, got = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            t = make_sales(million4, seed);
            q = half_query(seed);
        },
        [&] { want = engine::vectorized(t, q, baseline::select_range, baseline::refine_range); },
        [&] { got = engine::vectorized(t, q, select_range, refine_range); }, [&] { return got == want; }, 9, 361);
    const bool ok = tira::report("task1 query with your primitives", r, 3.1);

    // The four engines of engines.hpp on the last table (no goals).
    std::int64_t check = 0;
    const double volcano = median_ms(3, [&] { check += engine::volcano(t, q); });
    const double columns = median_ms(5, [&] { check += engine::column_at_a_time(t, q); });
    const double branches = median_ms(5, [&] { check += engine::vectorized(t, q, baseline::select_range, baseline::refine_range); });
    const double vectors = median_ms(5, [&] { check += engine::vectorized(t, q, select_range, refine_range); });
    const double avx2 = median_ms(5, [&] { check += engine::vectorized(t, q, select_range_avx2, refine_range); });
    const double fused = median_ms(5, [&] { check += engine::fused(t, q); });
    tira::keep(check);
    std::println("      4 M rows: one row at a time {:.1f} ms, one column at a time {:.1f} ms, vectors with branches {:.1f} ms,", volcano, columns,
                 branches);
    std::println("      vectors with your primitives {:.1f} ms, and with select_range_avx2 {:.1f} ms, one fused loop {:.1f} ms (no goals)", vectors,
                 avx2, fused);
    return ok;
}

bool bench_select_with(std::string_view task, engine::Select select_fn, double goal) {
    std::vector<std::int32_t> col;
    std::int32_t lo = 0, hi = 0;
    std::uint64_t want = 0, got = 0;
    alignas(64) std::array<std::uint16_t, batch_size> sel{};
    const auto run = [&](auto select) {
        std::uint64_t sum = 0;
        for (std::size_t start = 0; start < col.size(); start += batch_size) {
            const std::size_t k = select(std::span(col).subspan(start, std::min(batch_size, col.size() - start)), lo, hi, std::span(sel));
            sum += k * 0x9E37 + (k > 0 ? sel[0] + 3u * sel[k / 2] + 7u * sel[k - 1] : 0);
        }
        return sum;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            col.resize(million4);
            for (auto& x : col) x = static_cast<std::int32_t>(rng() % 1000);
            lo = static_cast<std::int32_t>(seed % 500);
            hi = lo + 500;  // half of the rows
        },
        [&] { want = run(baseline::select_range); }, [&] { got = run(select_fn); }, [&] { return got == want; }, 9, 362);
    return tira::report(task, r, goal);
}

// Two goals: the selection vector with AVX-512, and the one with AVX2.
bool bench_select() {
    const bool avx2 = bench_select_with("task2 select_range_avx2", select_range_avx2, 7.9);
    if (!has_avx512()) {
        std::println("task2 select_range_avx512: SKIPPED, this CPU has no AVX-512 (measure on the course machine)");
        return false;
    }
    return bench_select_with("task2 select_range_avx512", select_range_avx512, 7.9) && avx2;
}

// Batches as in the engine: 8 batches of 2048 rows are 192 KB with their results,
// and they stay in the L2 cache. The function runs over them many times, and one
// row changes before each call.
bool bench_nulls() {
    constexpr std::size_t batches = 8, n = batches * batch_size, passes = 100;
    std::vector<std::int32_t> a_base, a_user, b, out_a(n), out_b(n);
    std::vector<std::uint8_t> av, bv, ov_a(bitmap_bytes(n)), ov_b(bitmap_bytes(n));
    std::uint64_t got_a = 0, got_b = 0;
    const auto run = [&](auto add, std::vector<std::int32_t>& a, std::vector<std::int32_t>& out, std::vector<std::uint8_t>& ov) {
        std::uint64_t sum = 0;
        for (std::size_t p = 0; p < passes; ++p) {
            for (std::size_t s = 0; s < n; s += batch_size) {
                const std::size_t row = s + (p * 37 + s) % batch_size;
                a[row] ^= 1;
                const std::size_t bytes = batch_size / 8;
                sum += add(std::span(a).subspan(s, batch_size), std::span(av).subspan(s / 8, bytes), std::span(b).subspan(s, batch_size),
                           std::span(bv).subspan(s / 8, bytes), std::span(out).subspan(s, batch_size), std::span(ov).subspan(s / 8, bytes));
                sum = sum * 3 + ov[row / 8] + (is_valid(ov, row) ? static_cast<std::uint32_t>(out[row]) : 0);
            }
        }
        return sum;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a_base.resize(n);
            b.resize(n);
            av.assign(bitmap_bytes(n), 0);
            bv.assign(bitmap_bytes(n), 0);
            for (std::size_t i = 0; i < n; ++i) {
                const bool va = rng() % 10 != 0, vb = rng() % 10 != 0;  // 10 % nulls in each column
                if (va) av[i / 8] = static_cast<std::uint8_t>(av[i / 8] | 1u << (i % 8));
                if (vb) bv[i / 8] = static_cast<std::uint8_t>(bv[i / 8] | 1u << (i % 8));
                a_base[i] = static_cast<std::int32_t>(rng() % 2'000'001) - 1'000'000;
                b[i] = static_cast<std::int32_t>(rng() % 2'000'001) - 1'000'000;
                if (!(va && vb)) a_base[i] = 2'147'483'000, b[i] = 1'000'000;  // a null row: its values overflow
            }
            a_user = a_base;
        },
        [&] { got_a = run(baseline::add_checked, a_base, out_a, ov_a); }, [&] { got_b = run(add_checked, a_user, out_b, ov_b); },
        [&] {
            if (got_a != got_b || ov_a != ov_b) return false;
            for (std::size_t i = 0; i < n; ++i)
                if (is_valid(ov_a, i) && out_a[i] != out_b[i]) return false;
            return true;
        },
        9, 363);
    return tira::report("task3 add_checked, 2048 rows", r, 6.3);
}

bool bench_groups() {
    const std::size_t groups = 65536;
    std::vector<std::uint64_t> keys;
    std::vector<std::uint32_t> ids_a(million4), ids_b(million4);
    std::size_t size_a = 0, size_b = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            std::vector<std::uint64_t> pool(groups);
            for (auto& k : pool) k = rng();
            keys.resize(million4);
            for (auto& k : keys) k = pool[rng.below(groups)];
        },
        [&] {
            baseline::GroupTable table;
            for (std::size_t s = 0; s < keys.size(); s += batch_size)
                table.find_or_insert(std::span(keys).subspan(s, batch_size), std::span(ids_a).subspan(s, batch_size));
            size_a = table.size();
        },
        [&] {
            GroupTable table;
            for (std::size_t s = 0; s < keys.size(); s += batch_size)
                table.find_or_insert(std::span(keys).subspan(s, batch_size), std::span(ids_b).subspan(s, batch_size));
            size_b = table.size();
        },
        [&] { return size_a == size_b && ids_a == ids_b; }, 9, 364);
    return tira::report("task4 GroupTable, 64 K groups", r, 3.0);
}

bool bench_perfect() {
    // GROUP BY the day of the week (7 values) and the store (100 values): 700 groups.
    const std::size_t n = std::size_t{1} << 24;
    const Stats days{0, 6}, stores{1000, 1099};
    std::vector<std::int32_t> a, b, v;
    std::vector<Group2> want;
    std::optional<std::vector<Group2>> got;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a.resize(n);
            b.resize(n);
            v.resize(n);
            for (std::size_t i = 0; i < n; ++i) {
                a[i] = static_cast<std::int32_t>(rng.below(7));
                b[i] = 1000 + static_cast<std::int32_t>(rng.below(100));
                v[i] = static_cast<std::int32_t>(rng.below(2001)) - 1000;
            }
        },
        [&] { want = baseline::group_by2(a, b, v); }, [&] { got = perfect_group_by(a, days, b, stores, v); },
        [&] { return got.has_value() && *got == want; }, 7, 365);
    return tira::report("task5 perfect_group_by, 16 M rows", r, 6.4);
}

// Unique build keys, and probe keys of which 3 of 4 are in the build side.
void join_input(std::size_t build, std::size_t probe, std::uint64_t seed, std::vector<std::uint64_t>& b, std::vector<std::uint64_t>& p) {
    Random rng(seed);
    const std::uint64_t salt = rng();
    b.resize(build);
    for (std::size_t i = 0; i < build; ++i) b[i] = ((i + 1) * 0x9E3779B97F4A7C15ULL) ^ salt;  // unique: a multiplication by an odd number is a bijection
    p.resize(probe);
    for (auto& k : p) k = rng.below(4) != 0 ? b[rng.below(build)] : rng() | 1;  // a miss: an odd key with other high bits
}

bool bench_join() {
    std::vector<std::uint64_t> b, p;
    std::vector<std::uint32_t> pa, ba, pb, bb;
    std::size_t ka = 0, kb = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            join_input(million4, std::size_t{1} << 24, seed, b, p);  // the table is much larger than the caches
            for (auto* v : {&pa, &ba, &pb, &bb}) v->resize(p.size());
        },
        [&] { ka = baseline::hash_join(b, p, pa, ba); }, [&] { kb = hash_join(b, p, pb, bb); },
        [&] { return ka == kb && std::equal(pa.begin(), pa.begin() + static_cast<std::ptrdiff_t>(ka), pb.begin()) &&
                     std::equal(ba.begin(), ba.begin() + static_cast<std::ptrdiff_t>(ka), bb.begin()); },
        7, 366);
    return tira::report("task6 hash_join, 4 M x 16 M", r, 1.65);
}

bool bench_radix_join() {
    std::vector<std::uint64_t> b, p;
    std::vector<std::uint32_t> pa, ba, pb, bb;
    std::size_t ka = 0, kb = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            join_input(std::size_t{1} << 23, std::size_t{1} << 23, seed, b, p);  // two large sides
            for (auto* v : {&pa, &ba, &pb, &bb}) v->resize(p.size());
        },
        [&] { ka = baseline::hash_join(b, p, pa, ba); }, [&] { kb = radix_join(b, p, pb, bb); },
        [&] {
            if (ka != kb) return false;
            std::uint64_t sa = 0, sb = 0;  // the same probe rows match, and each match has the same key on the two sides
            for (std::size_t i = 0; i < ka; ++i) sa += pa[i] * 0x9E3779B97F4A7C15ULL;
            for (std::size_t i = 0; i < kb; ++i) {
                if (pb[i] >= p.size() || bb[i] >= b.size() || p[pb[i]] != b[bb[i]]) return false;
                sb += pb[i] * 0x9E3779B97F4A7C15ULL;
            }
            return sa == sb;
        },
        7, 367);
    return tira::report("task7 radix_join, 8 M x 8 M", r, 1.55);
}

bool bench_morsels() {
    const std::size_t n = std::size_t{1} << 24;
    std::vector<std::uint64_t> keys;
    std::vector<std::int32_t> values, f;
    std::vector<Group> want, got;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            std::vector<std::uint64_t> pool(4096);
            for (auto& k : pool) k = rng();
            // 8 regions of rows, and in each region another share of the rows
            // passes the filter: the work of a row depends on its region.
            std::vector<int> share = {2, 5, 10, 30, 60, 90, 95, 98};
            for (std::size_t i = share.size(); i-- > 1;) std::swap(share[i], share[rng.below(i + 1)]);
            keys.resize(n);
            values.resize(n);
            f.resize(n);
            for (std::size_t i = 0; i < n; ++i) {
                keys[i] = pool[rng.below(pool.size())];
                values[i] = static_cast<std::int32_t>(rng() % 2001) - 1000;
                const bool pass = static_cast<int>(rng.below(100)) < share[i * share.size() / n];
                f[i] = static_cast<std::int32_t>(pass ? rng.below(50) : 50 + rng.below(50));
            }
        },
        [&] { want = baseline::group_by(keys, values, f, 0, 50); }, [&] { got = parallel_group_by(keys, values, f, 0, 50); },
        [&] {
            std::ranges::sort(want, {}, &Group::key);
            std::ranges::sort(got, {}, &Group::key);
            return got == want;
        },
        7, 368);
    return tira::report("task8 parallel_group_by, 16 M rows", r, 2.8);
}

}  // namespace

int main(int argc, char** argv) {
    tira::Benchmarks b{{{"task1", bench_pipeline},
                        {"task2", bench_select},
                        {"task3", bench_nulls},
                        {"task4", bench_groups},
                        {"task5", bench_perfect},
                        {"task6", bench_join},
                        {"task7", bench_radix_join},
                        {"task8", bench_morsels}}};
    return b.run(argc, argv);
}
