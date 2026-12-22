// Speed goals for week 35. Run in the release build: ./w35_bench [task]
// Tasks 2 and 7 use OMP_NUM_THREADS threads (the grader uses 4). The second goal
// of task 5 needs AVX-512: it is the goal of the AVX2 version until the course
// machine measures it. The other goals were
// calibrated with GCC 16.2 on the machine of chapter 35 (cpp/CALIBRATION.md).
// Calibrate them again on the course machine.
#include <omp.h>

#include <algorithm>
#include <cstring>
#include <numeric>
#include <string_view>
#include <vector>

#include "data.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w35;

namespace {

constexpr std::size_t million4 = std::size_t{1} << 22;

void random_items(std::vector<Item>& items, std::size_t n, std::uint64_t seed) {
    Random rng(seed);
    items.resize(n);
    for (std::size_t i = 0; i < n; ++i) items[i] = {static_cast<std::uint32_t>(rng()), static_cast<std::uint32_t>(i)};
}

// 4 million items with random keys: 32 MB, larger than the caches.
bool bench_radix(std::string_view task, void (*sort)(std::span<Item>, std::span<Item>), double goal, std::uint64_t salt) {
    std::vector<Item> a, b, scratch_a(million4), scratch_b(million4);
    auto t = tira::compare_fresh([&](std::uint64_t seed) {
                                     random_items(a, million4, seed);
                                     b = a;
                                 },
                                 [&] { baseline::radix_sort(a, scratch_a); }, [&] { sort(b, scratch_b); }, [&] { return a == b; }, 7, salt);
    return tira::report(task, t, goal);
}

bool bench_sort16() {
    // About 120,000 small arrays of 1 to 16 values one after another (4 MB), as
    // the small parts at the end of a quicksort.
    const std::size_t n = std::size_t{1} << 20;
    std::vector<std::int32_t> a, b;
    std::vector<std::size_t> starts;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a.resize(n);
            for (auto& x : a) x = static_cast<std::int32_t>(rng());
            b = a;
            starts.clear();
            for (std::size_t i = 0; i < n; i += 1 + rng.below(16)) starts.push_back(i);
            starts.push_back(n);
        },
        [&] {
            for (std::size_t k = 0; k + 1 < starts.size(); ++k) baseline::sort16(std::span(a).subspan(starts[k], starts[k + 1] - starts[k]));
        },
        [&] {
            for (std::size_t k = 0; k + 1 < starts.size(); ++k) sort16(std::span(b).subspan(starts[k], starts[k + 1] - starts[k]));
        },
        [&] { return a == b; }, 9, 353);
    return tira::report("task3 sort16, 1 to 16 values", t, 4.1);
}

// 16 arrays of 64 K values (256 KB each, as the parts of a sort in the L2
// cache), and the median of each one as the pivot: the worst case for a branch.
struct PartitionInput {
    static constexpr std::size_t arrays = 16, n = std::size_t{1} << 16;
    std::vector<std::vector<std::int32_t>> values;
    std::vector<std::int32_t> pivots;
    void make(std::uint64_t seed) {
        values.resize(arrays);
        pivots.resize(arrays);
        for (std::size_t k = 0; k < arrays; ++k) {
            values[k] = make_ints(n, Pattern::random, seed + k);
            std::vector<std::int32_t> s = values[k];
            std::ranges::nth_element(s, s.begin() + n / 2);
            pivots[k] = s[n / 2];
        }
    }
};

// A quick check that out is a partition of in at the pivot with k small values.
bool is_partition(std::span<const std::int32_t> in, std::span<const std::int32_t> out, std::int32_t pivot, std::size_t k) {
    std::int64_t sum_in = 0, sum_out = 0;
    for (const std::int32_t x : in) sum_in += x;
    for (const std::int32_t x : out) sum_out += x;
    for (std::size_t i = 0; i < out.size(); ++i)
        if ((out[i] < pivot) != (i < k)) return false;
    return sum_in == sum_out;
}

// Arrays of 64 KB, and an output of the same size: the two fit in the L2 cache.
// Each array is partitioned with 8 pivots, so most rounds find it there, and the
// time is the time of the partition, not of the memory.
bool bench_partition_copy() {
    constexpr std::size_t arrays = 16, pivots = 8, n = std::size_t{1} << 14;
    std::vector<std::vector<std::int32_t>> values(arrays);
    std::vector<std::int32_t> pivot(arrays * pivots), out_a(n), out_b(n);
    std::vector<std::size_t> k_a(arrays * pivots), k_b(arrays * pivots);
    std::int64_t mix_a = 0, mix_b = 0;
    const auto run = [&](auto partition_fn, std::vector<std::int32_t>& out, std::vector<std::size_t>& k) {
        std::int64_t mix = 0;
        for (std::size_t j = 0; j < arrays * pivots; ++j) {
            k[j] = partition_fn(values[j / pivots], pivot[j], out);
            mix += (out[0] < pivot[j]) + 2 * (out[n - 1] < pivot[j]) + 4 * (out[k[j] == n ? 0 : k[j]] < pivot[j]);
        }
        return mix;
    };
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            for (std::size_t a = 0; a < arrays; ++a) {
                values[a] = make_ints(n, Pattern::random, seed + a);
                // Pivots near the median: 40 % to 60 % of the values are small.
                for (std::size_t j = 0; j < pivots; ++j)
                    pivot[a * pivots + j] = static_cast<std::int32_t>(static_cast<std::int64_t>(rng.below(858'993'459)) - 429'496'729);
            }
        },
        [&] { mix_a = run(baseline::partition_copy, out_a, k_a); }, [&] { mix_b = run(partition_copy, out_b, k_b); },
        [&] {  // the last output completely, and the numbers and three values of each other one
            return k_a == k_b && mix_a == mix_b && is_partition(values[arrays - 1], out_b, pivot.back(), k_b.back());
        },
        9, 354);
    return tira::report("task4 partition_copy, 64 KB", t, 3.1);
}

bool bench_partition_with(std::string_view task, std::size_t (*partition_fn)(std::span<std::int32_t>, std::int32_t), double goal) {
    PartitionInput in;
    std::vector<std::vector<std::int32_t>> a, b;
    std::vector<std::size_t> k_a(PartitionInput::arrays), k_b(PartitionInput::arrays);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            in.make(seed);
            a = in.values;
            b = in.values;
        },
        [&] {
            for (std::size_t k = 0; k < PartitionInput::arrays; ++k) k_a[k] = baseline::partition(a[k], in.pivots[k]);
        },
        [&] {
            for (std::size_t k = 0; k < PartitionInput::arrays; ++k) k_b[k] = partition_fn(b[k], in.pivots[k]);
        },
        [&] {
            for (std::size_t k = 0; k < PartitionInput::arrays; ++k)
                if (k_a[k] != k_b[k] || !is_partition(in.values[k], b[k], in.pivots[k], k_b[k])) return false;
            return true;
        },
        9, 355);
    return tira::report(task, t, goal);
}

// Two goals: the partition with AVX2, and the one with AVX-512.
bool bench_partition() {
    const bool avx2 = bench_partition_with("task5 partition, AVX2", partition, 5.2);
    if (!has_avx512()) {
        std::println("task5 partition, AVX-512: SKIPPED, this CPU has no AVX-512 (measure on the course machine)");
        return false;
    }
    return bench_partition_with("task5 partition, AVX-512", partition_avx512, 5.2) && avx2;
}

bool bench_quicksort() {
    const std::size_t n = std::size_t{1} << 20;  // 4 MB
    std::vector<std::int32_t> a, b;
    auto t = tira::compare_fresh([&](std::uint64_t seed) {
                                     a = make_ints(n, Pattern::random, seed);
                                     b = a;
                                 },
                                 [&] { baseline::quick_sort(a); }, [&] { quick_sort(b); }, [&] { return a == b; }, 9, 356);
    return tira::report("task6 quick_sort, 1 M values", t, 3.1);
}

bool bench_samplesort() {
    std::vector<double> a, b, scratch_a(million4), scratch_b(million4);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a.resize(million4);
            for (double& x : a) x = static_cast<double>(static_cast<std::int64_t>(rng())) * 1e-12;
            b = a;
        },
        [&] { baseline::parallel_sort(a, scratch_a); }, [&] { parallel_sort(b, scratch_b); }, [&] { return a == b; }, 7, 357);
    return tira::report("task7 parallel_sort, 4 M doubles", t, 3.7);
}

bool bench_merge() {
    const std::size_t k = 256, len = 16384;  // 4 million values, 32 MB
    std::vector<std::vector<std::uint64_t>> runs;
    std::vector<std::span<const std::uint64_t>> spans;
    std::vector<std::uint64_t> out_a(k * len), out_b(k * len);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            runs.assign(k, std::vector<std::uint64_t>(len));
            for (auto& run : runs) {
                for (auto& x : run) x = rng();
                std::ranges::sort(run);
            }
            spans.assign(runs.begin(), runs.end());
        },
        [&] { baseline::merge_runs(spans, out_a); }, [&] { merge_runs(spans, out_b); }, [&] { return out_a == out_b; }, 7, 358);
    return tira::report("task8 merge_runs, 256 runs", t, 3.2);
}

}  // namespace

int main(int argc, char** argv) {
    tira::Benchmarks b{{{"task1", [] { return bench_radix("task1 radix_sort, 4 M items", radix_sort, 6.3, 351); }},
                        {"task2", [] { return bench_radix("task2 parallel_radix_sort", parallel_radix_sort, 9.3, 352); }},
                        {"task3", bench_sort16},
                        {"task4", bench_partition_copy},
                        {"task5", bench_partition},
                        {"task6", bench_quicksort},
                        {"task7", bench_samplesort},
                        {"task8", bench_merge}}};
    return b.run(argc, argv);
}
