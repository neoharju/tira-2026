// Speed goals for week 43. Run them with the preset gpu: ./w43_bench [task]
// The inputs and the results are in the memory of the GPU. The times have the launch of the kernels and the wait for
// their end, but not the copies of the inputs. (For task 6, the simple version runs on the host.)
#include <algorithm>
#include <random>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w43;

namespace {

using Keys = std::vector<std::uint32_t>;
constexpr std::size_t many = 40'000'000;

template <class F, class B, class Y, class C>
tira::Timing compare_gpu_fresh(cuda::stream_ref stream, F&& fresh, B&& baseline, Y&& yours, C&& check, int rounds, std::uint64_t salt) {
    const auto l2 = static_cast<std::size_t>(stream.device().attribute(cuda::device_attributes::l2_cache_size));
    const std::size_t flush_bytes = std::max<std::size_t>(std::size_t{2} * l2, std::size_t{1} << 20);
    auto flush_buf = tira::gpu_buffer<std::uint8_t>(stream, flush_bytes);
    const auto flush_l2 = [&] {
        cuda::fill_bytes(stream, flush_buf, std::uint8_t{0});
        stream.sync();
    };
    std::vector<double> tb, ty;
    tira::Timing t;
    for (int r = -2; r < rounds; ++r) {
        fresh(tira::round_seed(salt, r));
        double b = 0, y = 0;
        if (r % 2 == 0) {
            flush_l2();
            b = tira::seconds(baseline);
            flush_l2();
            y = tira::seconds(yours);
        } else {
            flush_l2();
            y = tira::seconds(yours);
            flush_l2();
            b = tira::seconds(baseline);
        }
        if (!check()) {
            t.ok = false;
            return t;
        }
        if (r >= 0) tb.push_back(b), ty.push_back(y);
    }
    const auto percentile = [](std::vector<double> v, double p) {
        std::ranges::sort(v);
        const double at = p * static_cast<double>(v.size() - 1);
        const auto lo = static_cast<std::size_t>(at);
        const std::size_t hi = std::min(lo + 1, v.size() - 1);
        return v[lo] + (v[hi] - v[lo]) * (at - static_cast<double>(lo));
    };
    std::vector<double> ratios;
    ratios.reserve(tb.size());
    for (std::size_t i = 0; i < tb.size(); ++i) ratios.push_back(ty[i] > 0.0 ? tb[i] / ty[i] : 0.0);
    t.baseline = percentile(tb, 0.5);
    t.yours = percentile(ty, 0.5);
    t.ratio = percentile(ratios, 0.5);
    t.spread = t.ratio > 0.0 ? (percentile(ratios, 0.75) - percentile(ratios, 0.25)) / t.ratio : 0.0;
    t.fresh = true;
    return t;
}

template <class T>
void copy(cuda::stream_ref stream, const std::vector<T>& values, cuda::device_buffer<T>& gpu) {
    cuda::copy_bytes(stream, values, gpu);
    stream.sync();
}

void random_keys(std::uint64_t seed, Keys& keys) {
    std::mt19937_64 rng(seed);
    for (std::size_t i = 0; i < keys.size(); i += 2) {
        const std::uint64_t x = rng();
        keys[i] = static_cast<std::uint32_t>(x);
        if (i + 1 < keys.size()) keys[i + 1] = static_cast<std::uint32_t>(x >> 32);
    }
}

// The tasks 1 to 3 get keys and make an array. `baseline` and `yours` start the kernels.
template <class Baseline, class Yours>
bool bench_keys(const char* name, std::size_t results, Baseline baseline, Yours yours, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    Keys keys(many);
    auto in = tira::gpu_buffer<std::uint32_t>(stream, many);
    auto want = tira::gpu_buffer<std::uint32_t>(stream, results), got = tira::gpu_buffer<std::uint32_t>(stream, results);
    auto t = compare_gpu_fresh(stream, [&](std::uint64_t seed) { random_keys(seed, keys), copy(stream, keys, in); },
                               [&] { baseline(stream, in, want), stream.sync(); }, [&] { yours(stream, in, got), stream.sync(); },
                               [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 8, salt);
    return tira::report(name, t, goal);
}

bool bench_histograms() { return bench_keys("task1 histograms", 1024, baseline::histograms, histograms, 431, 8.0); }  // provisional

bool bench_digit() {
    const auto digit_1 = [](auto f) { return [f](cuda::stream_ref stream, auto& in, auto& out) { f(stream, in, 1, out); }; };
    return bench_keys("task2 sort_by_digit", many, digit_1(baseline::sort_by_digit), digit_1(sort_by_digit), 432, 1.1);  // provisional
}

bool bench_tiles() {
    const auto digit_1 = [](auto f) { return [f](cuda::stream_ref stream, auto& in, auto& out) { f(stream, in, 1, out); }; };
    return bench_keys("task3 sort_tiles", many, digit_1(baseline::sort_tiles), digit_1(sort_tiles), 433, 5.0);  // provisional
}

// The radix sort of NVIDIA's library also needs one sweep for each digit. You don't have to be faster.
bool bench_sort() {
    cuda::stream stream{tira::gpu()};
    Keys keys(many);
    auto want = tira::gpu_buffer<std::uint32_t>(stream, many), got = tira::gpu_buffer<std::uint32_t>(stream, many);
    auto other = tira::gpu_buffer<std::uint32_t>(stream, many);
    auto t = compare_gpu_fresh(stream, [&](std::uint64_t seed) { random_keys(seed, keys), copy(stream, keys, want), copy(stream, keys, got); },
                               [&] { baseline::library_sort(stream, want, other), stream.sync(); },
                               [&] { radix_sort(stream, got, other), stream.sync(); },
                               [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 8, 434);
    return tira::report("task4 radix_sort (yours / CUB)", t, 0.7);  // provisional
}

bool bench_merge() {
    cuda::stream stream{tira::gpu()};
    constexpr std::size_t half = many / 2;
    std::vector<Item> a(half), b(half);
    auto gpu_a = tira::gpu_buffer<Item>(stream, half), gpu_b = tira::gpu_buffer<Item>(stream, half);
    auto want = tira::gpu_buffer<Item>(stream, many), got = tira::gpu_buffer<Item>(stream, many);
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {  // sorted keys with random distances from 0 to 200
            std::mt19937_64 rng(seed);
            for (auto* items : {&a, &b}) {
                std::uint32_t key = 0, number = 0;
                for (Item& x : *items) x = {key += static_cast<std::uint32_t>(rng() % 201), number++};
            }
            copy(stream, a, gpu_a), copy(stream, b, gpu_b);
        },
        [&] { baseline::merge(stream, gpu_a, gpu_b, want), stream.sync(); }, [&] { merge(stream, gpu_a, gpu_b, got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 8, 435);
    return tira::report("task5 merge", t, 2.5);  // provisional
}

constexpr std::size_t slots = std::size_t{1} << 24;

// Pairs with random keys. Some of the keys come more than once.
void random_pairs(std::uint64_t seed, std::vector<Slot>& pairs) {
    std::mt19937_64 rng(seed);
    for (Slot& p : pairs) {
        p = rng();
        if (key_of(p) == ~0u) p = 0;
    }
}

bool bench_insert() {
    cuda::stream stream{tira::gpu()};
    std::vector<Slot> pairs(12'000'000), want(slots);  // the table is 72 % full at the end
    auto gpu_pairs = tira::gpu_buffer<Slot>(stream, pairs.size()), table = tira::gpu_buffer<Slot>(stream, slots);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            random_pairs(seed, pairs), copy(stream, pairs, gpu_pairs);
            std::ranges::fill(want, empty);
            cuda::fill_bytes(stream, table, 0xff);
            stream.sync();
        },
        [&] { baseline::insert(pairs, want); }, [&] { insert(stream, gpu_pairs, table), stream.sync(); },
        [&] {  // verify probe-chain reachability before sorting to compare multisets
            auto got = tira::to_host(stream, table);
            const std::size_t buckets = got.size() / bucket_size;
            bool reachable = true;
#pragma omp parallel for reduction(&& : reachable) schedule(static)
            for (std::size_t place = 0; place < got.size(); ++place) {
                const Slot slot = got[place];
                if (slot == empty) continue;
                const std::uint32_t key = key_of(slot);
                std::size_t walk = bucket_size * first_bucket(key, buckets);
                while (walk != place && got[walk] != empty && key_of(got[walk]) != key)
                    walk = (walk + 1) % bucket_size != 0 ? walk + 1 : bucket_size * next_bucket(walk / bucket_size, key, buckets);
                if (walk != place) reachable = false;
            }
            if (!reachable) return false;
            std::ranges::sort(got), std::ranges::sort(want);
            return got == want;
        },
        6, 436);
    return tira::report("task6 insert (GPU / all cores)", t, 3.5);  // provisional
}

bool bench_find() {
    cuda::stream stream{tira::gpu()};
    std::vector<Slot> pairs(slots / 10 * 9), table(slots), single(slots);  // both tables are 90 % full
    Keys keys(many);
    auto gpu_table = tira::gpu_buffer<Slot>(stream, slots), gpu_single = tira::gpu_buffer<Slot>(stream, slots);
    auto gpu_keys = tira::gpu_buffer<std::uint32_t>(stream, many);
    auto want = tira::gpu_buffer<std::uint32_t>(stream, many), got = tira::gpu_buffer<std::uint32_t>(stream, many);
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {  // half of the keys are in the table
            random_pairs(seed, pairs);
            std::ranges::fill(table, empty), std::ranges::fill(single, empty);
            baseline::insert(pairs, table), baseline::insert_without_buckets(pairs, single);
            std::mt19937_64 rng(seed + 1);
            for (auto& k : keys) {
                const std::uint64_t x = rng();
                k = x % 2 ? key_of(pairs[x / 2 % pairs.size()]) : static_cast<std::uint32_t>((x >> 32) % 0xffffffff);
            }
            copy(stream, table, gpu_table), copy(stream, single, gpu_single), copy(stream, keys, gpu_keys);
        },
        [&] { baseline::find_without_buckets(stream, gpu_single, gpu_keys, want), stream.sync(); }, [&] { find(stream, gpu_table, gpu_keys, got), stream.sync(); },
        [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 8, 437);
    return tira::report("task7 find (buckets / single slots)", t, 1.8);  // provisional
}

// The keys belong to a number of groups with random names.
bool bench_groups(const char* name, std::size_t number, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    Keys keys(many), names(number);
    auto in = tira::gpu_buffer<std::uint32_t>(stream, many);
    auto want = tira::gpu_buffer<Slot>(stream, number), got = tira::gpu_buffer<Slot>(stream, number);
    std::size_t want_size = 0, got_size = 0;
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (auto& x : names) x = static_cast<std::uint32_t>(rng() % 0xffffffff);
            for (auto& k : keys) k = names[rng() % names.size()];
            copy(stream, keys, in);
        },
        [&] { want_size = baseline::count_groups(stream, in, want), stream.sync(); },
        [&] { got_size = count_groups(stream, in, got), stream.sync(); },
        [&] {
            auto a = tira::to_host(stream, want), b = tira::to_host(stream, got);
            a.resize(want_size), b.resize(got_size);
            return a == b;
        },
        6, salt);
    return tira::report(name, t, goal);
}

bool bench_few_and_many_groups() {
    const bool few = bench_groups("task8 count_groups, 1,000 groups", 1000, 438, 3.0);              // provisional
    const bool many_groups = bench_groups("task8 count_groups, 10 million groups", 10'000'000, 439, 0.8);  // provisional
    return few && many_groups;
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_histograms},
                             {"task2", bench_digit},
                             {"task3", bench_tiles},
                             {"task4", bench_sort},
                             {"task5", bench_merge},
                             {"task6", bench_insert},
                             {"task7", bench_find},
                             {"task8", bench_few_and_many_groups}}}
        .run(argc, argv);
}
