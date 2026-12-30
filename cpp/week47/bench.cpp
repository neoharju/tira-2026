// Speed goals for week 47. Run them with the preset gpu: ./w47_bench [task]
// The columns and the results are in the memory of the GPU. The times have the launch of the kernels, the wait for their end, and the
// memory that a function makes for its own data.
#include <algorithm>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w47;

namespace {

using Values = std::vector<std::int32_t>;
using Numbers = std::vector<std::uint32_t>;

constexpr std::size_t million = 1'000'000;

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

// A filter for two columns, and the sum of the products of two others.
bool bench_filter() {
    cuda::stream stream{tira::gpu()};
    const std::size_t rows = 60 * million;
    GpuColumn day(stream, rows), discount(stream, rows), price(stream, rows), quantity(stream, rows);
    auto selected = tira::gpu_buffer<std::uint32_t>(stream, words_for(rows));
    Total want{}, got{};
    const auto run = [&](auto one_filter, auto sum) {
        cuda::fill_bytes(stream, selected, 0xff);
        one_filter(stream, day.view(), 800, 1200, selected);
        one_filter(stream, discount.view(), 4, 7, selected);
        const Total total = sum(stream, price.view(), quantity.view(), selected);
        stream.sync();
        return total;
    };
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            day = GpuColumn(stream, random_values(rows, 0, 2556, seed), random_bits(rows, 1, 0));
            discount = GpuColumn(stream, random_values(rows, 0, 11, seed + 1), random_bits(rows, 0.9, seed));
            price = GpuColumn(stream, random_values(rows, 100, 100'000, seed + 2), random_bits(rows, 1, 0));
            quantity = GpuColumn(stream, random_values(rows, 1, 51, seed + 3), random_bits(rows, 0.95, seed + 1));
        },
        [&] { want = run(baseline::filter, baseline::sum_of_products); }, [&] { got = run(filter, sum_of_products); }, [&] { return want == got; }, 10, 471);
    return tira::report("task1 filter and sum_of_products", t, 3.0);  // provisional
}

bool bench_copy_rows() {
    cuda::stream stream{tira::gpu()};
    const std::size_t rows = 60 * million, many = 3;
    std::vector<GpuColumn> columns, want, got;
    std::vector<Column> in;
    std::vector<NewColumn> want_out, got_out;
    for (std::size_t c = 0; c < many; ++c) {
        columns.emplace_back(stream, random_values(rows, 0, 1000, c), random_bits(rows, 0.9, c));
        for (auto* results : {&want, &got}) results->emplace_back(stream, Values(rows), Numbers(words_for(rows)));
    }
    for (std::size_t c = 0; c < many; ++c) in.push_back(columns[c].view()), want_out.push_back(want[c].new_view()), got_out.push_back(got[c].new_view());
    auto selected = tira::gpu_buffer<std::uint32_t>(stream, words_for(rows));
    std::uint32_t want_rows = 0, got_rows = 0;
    auto t = compare_gpu_fresh(stream, [&](std::uint64_t seed) { selected = tira::to_gpu(stream, random_bits(rows, 0.1, seed)); },
                               [&] { want_rows = baseline::copy_rows(stream, in, selected, want_out), stream.sync(); }, [&] { got_rows = copy_rows(stream, in, selected, got_out), stream.sync(); },
                               [&] {
                                   bool same = want_rows == got_rows;
                                   for (std::size_t c = 0; c < many && same; ++c) {
                                       const auto a = tira::to_host(stream, want[c].values), b = tira::to_host(stream, got[c].values);
                                       const auto x = tira::to_host(stream, want[c].valid), y = tira::to_host(stream, got[c].valid);
                                       same = std::equal(x.begin(), x.begin() + static_cast<std::ptrdiff_t>(words_for(want_rows)), y.begin());
                                       for (std::size_t i = 0; i < want_rows && same; ++i) same = a[i] == b[i] || (x[i / 32] >> i % 32 & 1) == 0;
                                   }
                                   return same;
                               },
                               10, 472);
    return tira::report("task2 copy_rows, 3 columns, 10 % of the rows", t, 3.5);  // provisional
}

bool bench_copy_strings() {
    cuda::stream stream{tira::gpu()};
    const std::size_t rows = 2 * million;
    const GpuStrings comments = to_gpu(stream, random_comments(rows, 1));
    auto chosen = tira::gpu_buffer<std::uint32_t>(stream, rows / 2);
    std::unique_ptr<GpuStrings> want, got;
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            want.reset(), got.reset();
            Values numbers = random_values(rows / 2, 0, static_cast<std::int32_t>(rows), seed);
            std::ranges::sort(numbers);  // as after a filter
            chosen = tira::to_gpu(stream, Numbers(numbers.begin(), numbers.end()));
        },
        [&] { want = std::make_unique<GpuStrings>(baseline::copy_strings(stream, comments.view(), chosen)), stream.sync(); },
        [&] { got = std::make_unique<GpuStrings>(copy_strings(stream, comments.view(), chosen)), stream.sync(); },
        [&] { return tira::to_host(stream, want->offsets) == tira::to_host(stream, got->offsets) && tira::to_host(stream, want->chars) == tira::to_host(stream, got->chars); }, 10, 473);
    return tira::report("task3 copy_strings, 1 million comments", t, 3.5);  // provisional
}

bool bench_unpack() {
    cuda::stream stream{tira::gpu()};
    const std::size_t rows = 100 * million;
    std::unique_ptr<GpuPacked> column;
    auto want = tira::gpu_buffer<std::int32_t>(stream, rows), got = tira::gpu_buffer<std::int32_t>(stream, rows);
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            Values values = random_values(rows, 0, 1000, seed);
            // Every second block is sorted, so it has the form with differences.
            for (std::size_t b = 0; b + 2 * block_rows <= rows; b += 2 * block_rows) std::sort(values.begin() + static_cast<std::ptrdiff_t>(b), values.begin() + static_cast<std::ptrdiff_t>(b + block_rows));
            column.reset();
            column = std::make_unique<GpuPacked>(pack(stream, values));
        },
        [&] { baseline::unpack(stream, column->view(), want), stream.sync(); }, [&] { unpack(stream, column->view(), got), stream.sync(); }, [&] { return tira::to_host(stream, want) == tira::to_host(stream, got); }, 8, 474);
    return tira::report("task4 unpack, 100 million rows", t, 30.0);  // provisional
}

bool bench_groups(const char* name, std::uint32_t different, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    const std::size_t rows = 20 * million;
    const auto values = tira::to_gpu(stream, random_values(rows, -1'000'000, 1'000'000, 1));
    auto keys = tira::gpu_buffer<std::uint32_t>(stream, rows);
    auto want = tira::gpu_buffer<Group>(stream, different), got = tira::gpu_buffer<Group>(stream, different);
    std::uint32_t want_size = 0, got_size = 0;
    auto t = compare_gpu_fresh(stream, [&](std::uint64_t seed) { keys = tira::to_gpu(stream, random_keys(rows, different, seed)); },
                               [&] { want_size = baseline::group_by(stream, keys, values, want), stream.sync(); },
                               [&] { got_size = group_by(stream, keys, values, got), stream.sync(); },
                               [&] {
                                   auto a = tira::to_host(stream, want), b = tira::to_host(stream, got);
                                   a.resize(want_size), b.resize(got_size);
                                   std::ranges::sort(a, {}, &Group::key), std::ranges::sort(b, {}, &Group::key);
                                   return a == b;
                               },
                               10, salt);
    return tira::report(name, t, goal);
}

bool bench_few_and_many_groups() {
    const bool few = bench_groups("task5 group_by, 300 groups", 300, 475, 4.5);                  // provisional
    const bool many = bench_groups("task5 group_by, 1 million groups", 1'000'000, 476, 2.5);  // provisional
    return few && many;
}

bool bench_join() {
    cuda::stream stream{tira::gpu()};
    const std::size_t small_rows = million / 2, large_rows = 10 * million;
    auto small = tira::gpu_buffer<std::uint32_t>(stream, small_rows), large = tira::gpu_buffer<std::uint32_t>(stream, large_rows);
    std::unique_ptr<cuda::device_buffer<RowPair>> want, got;
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            want.reset(), got.reset();
            small = tira::to_gpu(stream, random_keys(small_rows, million, seed)), large = tira::to_gpu(stream, random_keys(large_rows, million, seed + 1));
        },
        [&] { want = std::make_unique<cuda::device_buffer<RowPair>>(baseline::join(stream, small, large)), stream.sync(); }, [&] { got = std::make_unique<cuda::device_buffer<RowPair>>(join(stream, small, large)), stream.sync(); },
        [&] {
            auto a = tira::to_host(stream, *want), b = tira::to_host(stream, *got);
            std::ranges::sort(a), std::ranges::sort(b);
            return a == b;
        },
        6, 477);
    return tira::report("task6 join, 500,000 and 10 million rows", t, 3.0);  // provisional
}

bool bench_find_word() {
    cuda::stream stream{tira::gpu()};
    const std::size_t rows = 4 * million;
    std::unique_ptr<GpuStrings> comments;
    auto want = tira::gpu_buffer<std::uint32_t>(stream, words_for(rows)), got = tira::gpu_buffer<std::uint32_t>(stream, words_for(rows));
    auto t = compare_gpu_fresh(stream, [&](std::uint64_t seed) {
        comments.reset();
        comments = std::make_unique<GpuStrings>(to_gpu(stream, random_comments(rows, seed)));
    },
                               [&] { baseline::find_word(stream, comments->view(), "never return", want), stream.sync(); }, [&] { find_word(stream, comments->view(), "never return", got), stream.sync(); },
                               [&] { return tira::to_host(stream, want) == tira::to_host(stream, got); }, 8, 478);
    return tira::report("task7 find_word, 4 million comments", t, 9.0);  // provisional
}

bool bench_query() {
    cuda::stream stream{tira::gpu()};
    const Shop shop = make_shop(60 * million, 200'000, 1);
    const GpuShop on_gpu(stream, shop);
    auto want = tira::gpu_buffer<std::int64_t>(stream, categories), got = tira::gpu_buffer<std::int64_t>(stream, categories);
    Query query;
    auto t = compare_gpu_fresh(
        stream,
        [&](std::uint64_t seed) {
            const auto first = static_cast<std::int32_t>(seed % 2000);
            query = {first, first + 365, static_cast<std::int32_t>(seed % 7), static_cast<std::int32_t>(seed % 7 + 3), std::vector<std::string>{"lamp", "chair", "clock", "tea pot"}[seed % 4]};
        },
        [&] { baseline::revenue(stream, on_gpu.sales(), on_gpu.products(), query, want), stream.sync(); }, [&] { revenue(stream, on_gpu.sales(), on_gpu.products(), query, got), stream.sync(); },
        [&] { return tira::to_host(stream, want) == tira::to_host(stream, got); }, 10, 479);
    return tira::report("task8 revenue, 60 million sales", t, 200.0);  // provisional
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_filter},
                             {"task2", bench_copy_rows},
                             {"task3", bench_copy_strings},
                             {"task4", bench_unpack},
                             {"task5", bench_few_and_many_groups},
                             {"task6", bench_join},
                             {"task7", bench_find_word},
                             {"task8", bench_query}}}
        .run(argc, argv);
}
