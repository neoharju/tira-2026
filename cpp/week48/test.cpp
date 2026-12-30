// Tests for week 48. ctest --preset gpu -R w48.task1 runs the tests of task 1.
//
// If this computer has only one GPU, it's in the lists more than once. The streams of the lists wait for random times, so that the result is
// wrong if your code forgets to wait for something.
#include <doctest/doctest.h>

#include <algorithm>
#include <cuda/algorithm>
#include <cuda/buffer>
#include <cuda/memory_pool>
#include <cuda_runtime.h>
#include <map>
#include <numeric>
#include <random>
#include <ranges>
#include <string>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"

using namespace w48;

namespace {

using Numbers = std::vector<std::uint32_t>;

Numbers random_numbers(std::size_t n, std::uint32_t low, std::uint32_t high, std::uint64_t seed) {
    std::mt19937_64 random(seed);
    std::uniform_int_distribution<std::uint32_t> number(low, high);
    Numbers values(n);
    for (std::uint32_t& x : values) x = number(random);
    return values;
}

// The first place where two arrays are different, as a text for the output of a failed test.
template <class T>
std::string difference(const std::vector<T>& got, const std::vector<T>& want) {
    if (got.size() != want.size()) return "the size is " + std::to_string(got.size()) + " and not " + std::to_string(want.size());
    const auto [g, w] = std::ranges::mismatch(got, want);
    if (g == got.end()) return "";
    return "place " + std::to_string(g - got.begin()) + " of " + std::to_string(got.size()) + " has " + std::to_string(*g) + " and not " + std::to_string(*w);
}

// The most memory of the GPU that `work` has used at one time.
// Measures stream-ordered pool allocations (`cuda::make_device_buffer` / `cudaMallocAsync`), which tasks 1 and 2 require.
// If no stream-ordered pool memory was used, falls back to any non-pool `cudaMemGetInfo` delta (excluding pool reservations)
// so a leaked raw `cudaMalloc` is not silently reported as 0.
template <class F>
std::size_t memory_of(F&& work) {
    using namespace cuda::memory_pool_attributes;
    auto pool = cuda::device_default_memory_pool(tira::gpu());
    const std::size_t before = pool.attribute(used_mem_current);
    const std::size_t reserved_before = pool.attribute(reserved_mem_current);
    std::size_t free_before = 0, total = 0;
    tira::check_cuda(cudaMemGetInfo(&free_before, &total), "cudaMemGetInfo");
    pool.set_attribute(used_mem_high, 0);
    work();
    const std::size_t high = pool.attribute(used_mem_high);
    const std::size_t pool_peak = high > before ? high - before : 0;
    const std::size_t reserved_after = pool.attribute(reserved_mem_current);
    const std::size_t reserved_delta = reserved_after > reserved_before ? reserved_after - reserved_before : 0;
    std::size_t free_after = 0;
    tira::check_cuda(cudaMemGetInfo(&free_after, &total), "cudaMemGetInfo");
    const std::size_t live_delta = free_before > free_after ? free_before - free_after : 0;
    const std::size_t non_pool_delta = live_delta > reserved_delta ? live_delta - reserved_delta : 0;
    return pool_peak + non_pool_delta;
}

// Calls a function in the middle of a program. When it starts, the streams of the GPUs are still busy with the values of its arrays. Directly
// after it, they copy the results and then write something else into the arrays. The function returns these results.
template <class F>
std::vector<Numbers> in_a_program(Gpus& gpus, const std::vector<Numbers>& values, F&& function) {
    std::vector<cuda::device_buffer<std::uint32_t>> inputs, data, results;
    Parts parts;
    for (int g = 0; g < gpus.size(); ++g) {
        const std::size_t n = values[g].size();
        inputs.push_back(tira::to_gpu(gpus[g].stream, values[g]));
        data.push_back(tira::gpu_buffer<std::uint32_t>(gpus[g].stream, n));
        results.push_back(tira::gpu_buffer<std::uint32_t>(gpus[g].stream, n));
        parts.push_back(data[g]);
    }
    gpus.sync();
    for (int g = 0; g < gpus.size(); ++g) cuda::copy_bytes(gpus[g].stream, inputs[g], data[g]);
    function(parts);
    for (int g = 0; g < gpus.size(); ++g) {
        cuda::copy_bytes(gpus[g].stream, data[g], results[g]);
        cuda::fill_bytes(gpus[g].stream, data[g], 0xab);
    }
    gpus.sync();
    std::vector<Numbers> got;
    for (int g = 0; g < gpus.size(); ++g) got.push_back(tira::to_host(gpus[g].stream, results[g]));
    return got;
}

}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: every value goes through the kernel once, and the results come back to the right places") {
    const std::size_t part = tira::checked ? 10'000 : 100'000;
    cuda::stream stream{tira::gpu()};
    for (const std::size_t n : {std::size_t{0}, std::size_t{1}, part - 1, part, part + 1, 2 * part, 3 * part, 3 * part + 1, 7 * part + 5, 20 * part}) {
        CAPTURE(n);
        auto data = cuda::make_pinned_buffer<float>(stream, n, cuda::no_init);
        stream.sync();
        std::vector<float> want(n);
        for (std::size_t i = 0; i < n; ++i) {
            data.data()[i] = static_cast<float>(i % 1000);
            want[i] = 0.5f * static_cast<float>(i % 1000) + static_cast<float>(i % 1024) / 1024;
        }
        process(tira::gpu(), data, part, short_work);
        CHECK(difference(std::vector<float>(data.begin(), data.end()), want) == "");
    }
}

TEST_CASE("task1: the GPU never has more than three parts") {
    const std::size_t part = 1'000'000, n = 10 * part;
    cuda::stream stream{tira::gpu()};
    auto data = cuda::make_pinned_buffer<float>(stream, n, 1.0f);
    stream.sync();
    const std::size_t bytes = memory_of([&] { process(tira::gpu(), data, part, short_work); });
    CAPTURE(bytes);
    CHECK(bytes <= 3 * part * sizeof(float) + 100'000);
}

// ---------------------------------------------------------------- Task 2

namespace {

void check_sort_large(const Numbers& values, std::size_t memory) {
    cuda::stream stream{tira::gpu()};
    auto keys = cuda::make_pinned_buffer<std::uint32_t>(stream, values.size(), cuda::no_init);
    auto sorted = cuda::make_pinned_buffer<std::uint32_t>(stream, values.size(), cuda::no_init);
    stream.sync();
    std::ranges::copy(values, keys.data());
    const std::size_t bytes = memory_of([&] { sort_large(tira::gpu(), keys, sorted, memory); });
    Numbers want = values;
    std::ranges::sort(want);
    CHECK(difference(Numbers(sorted.begin(), sorted.end()), want) == "");
    CAPTURE(bytes);
    CAPTURE(memory);
    CHECK(bytes <= memory);
}

}  // namespace

TEST_CASE("task2: random keys, with less and with more memory than they need") {
    const std::size_t memory = 4 << 20;
    for (const std::size_t n : {0uz, 1uz, 2uz, 1000uz, 170'000uz, 400'001uz, tira::checked ? 600'000uz : 5'000'001uz}) {
        CAPTURE(n);
        check_sort_large(random_numbers(n, 0, ~0u, n + 1), memory);
    }
    check_sort_large(random_numbers(tira::checked ? 300'000 : 3'000'000, 0, ~0u, 5), 64 << 20);
}

TEST_CASE("task2: many equal keys, sorted keys, and the largest and smallest key") {
    const std::size_t memory = 4 << 20, n = tira::checked ? 550'000 : 2'000'000;
    check_sort_large(Numbers(n, 7), memory);
    check_sort_large(Numbers(n, ~0u), memory);
    check_sort_large(random_numbers(n, 0, 3, 1), memory);
    check_sort_large(random_numbers(n, ~0u - 1, ~0u, 2), memory);
    Numbers up(n);
    std::iota(up.begin(), up.end(), 0u);
    check_sort_large(up, memory);
    check_sort_large(Numbers(up.rbegin(), up.rend()), memory);
}

// ---------------------------------------------------------------- Task 3

namespace {

// A plate for the host: all rows, the first and the last one are the edge.
std::vector<float> heat_on_host(std::vector<float> now, std::size_t width, int steps) {
    std::vector<float> next = now;
    for (int step = 0; step < steps; ++step) {
        for (std::size_t y = 1; y + 1 < now.size() / width; ++y)
            for (std::size_t x = 1; x + 1 < width; ++x) {
                const std::size_t i = y * width + x;
                next[i] = 0.25f * ((now[i - width] + now[i + width]) + (now[i - 1] + now[i + 1]));
            }
        std::swap(now, next);
    }
    return now;
}

void check_heat(std::size_t width, const std::vector<std::size_t>& rows, int steps, std::uint64_t seed) {
    CAPTURE(width);
    CAPTURE(rows.size());
    CAPTURE(rows.front());
    CAPTURE(steps);
    Gpus gpus(static_cast<int>(rows.size()), seed);
    std::mt19937_64 random(seed);
    std::vector<float> whole((std::accumulate(rows.begin(), rows.end(), std::size_t{2})) * width);
    for (float& x : whole) x = std::uniform_real_distribution<float>(0, 100)(random);

    std::vector<cuda::device_buffer<float>> inputs, results;
    Plate plate{width, rows, {}, {}};
    for (std::size_t g = 0, first = 0; g < rows.size(); first += rows[g++]) {
        Stream& stream = gpus[static_cast<int>(g)].stream;
        const std::vector<float> part(whole.begin() + static_cast<std::ptrdiff_t>(first * width), whole.begin() + static_cast<std::ptrdiff_t>((first + rows[g] + 2) * width));
        inputs.push_back(tira::to_gpu(stream, part));
        for (auto* list : {&plate.now, &plate.next, &results}) list->push_back(tira::gpu_buffer<float>(stream, part.size()));
    }
    gpus.sync();
    for (std::size_t g = 0; g < rows.size(); ++g)
        for (auto* list : {&plate.now, &plate.next}) cuda::copy_bytes(gpus[static_cast<int>(g)].stream, inputs[g], (*list)[g]);
    heat(gpus, plate, steps);
    for (std::size_t g = 0; g < rows.size(); ++g) {
        Stream& stream = gpus[static_cast<int>(g)].stream;
        cuda::copy_bytes(stream, plate.now[g], results[g]);
        cuda::fill_bytes(stream, plate.now[g], 0xab);
        cuda::fill_bytes(stream, plate.next[g], 0xab);
    }
    gpus.sync();
    std::vector<float> got(whole.begin(), whole.begin() + static_cast<std::ptrdiff_t>(width));  // the edges, and the rows of the parts between them
    for (std::size_t g = 0; g < rows.size(); ++g) {
        const std::vector<float> part = tira::to_host(gpus[static_cast<int>(g)].stream, results[g]);
        got.insert(got.end(), part.begin() + static_cast<std::ptrdiff_t>(width), part.end() - static_cast<std::ptrdiff_t>(width));
    }
    got.insert(got.end(), whole.end() - static_cast<std::ptrdiff_t>(width), whole.end());
    CHECK(difference(got, heat_on_host(whole, width, steps)) == "");
}

}  // namespace

TEST_CASE("task3: the parts have the same values as a plate in one piece") {
    for (const int steps : {0, 1, 2, 7, 20}) {
        check_heat(33, {8}, steps, 1);
        check_heat(40, {10, 10}, steps, 2);
        check_heat(70, {3, 9, 2, 5}, steps, 3);
    }
    check_heat(200, {50, 60, 70}, 30, 4);
}

TEST_CASE("task3: parts with one row, and narrow plates") {
    for (const int steps : {1, 2, 5}) {
        check_heat(20, {1, 1}, steps, 5);
        check_heat(20, {1, 1, 1, 1}, steps, 6);
        check_heat(20, {2, 1, 3, 1, 2}, steps, 7);
        check_heat(3, {4, 4}, steps, 8);
        check_heat(2, {4, 4}, steps, 9);
    }
}

// ---------------------------------------------------------------- Task 4

TEST_CASE("task4: all GPUs get the data of the first one") {
    for (int p = 1; p <= (tira::checked ? 6 : 16); ++p) {
        CAPTURE(p);
        Gpus gpus(p, static_cast<std::uint64_t>(p));
        std::vector<Numbers> values;
        for (int g = 0; g < p; ++g) values.push_back(random_numbers(10'000, 0, ~0u, static_cast<std::uint64_t>(100 * p + g)));
        const std::vector<Numbers> got = in_a_program(gpus, values, [&](const Parts& parts) { broadcast(gpus, parts, 0); });
        for (int g = 0; g < p; ++g) CHECK(difference(got[g], values[0]) == "");
    }
}

TEST_CASE("task4: every GPU can be the root, and the arrays can have any size") {
    for (const int p : {2, 3, 5})
        for (int root = 0; root < p; ++root)
            for (const std::size_t n : {0uz, 1uz, 300'000uz}) {
                CAPTURE(p);
                CAPTURE(root);
                CAPTURE(n);
                Gpus gpus(p, 7 * n + static_cast<std::uint64_t>(p * root + 1));
                std::vector<Numbers> values;
                for (int g = 0; g < p; ++g) values.push_back(random_numbers(n, 0, ~0u, static_cast<std::uint64_t>(g)));
                const std::vector<Numbers> got = in_a_program(gpus, values, [&](const Parts& parts) { broadcast(gpus, parts, root); });
                for (int g = 0; g < p; ++g) CHECK(difference(got[g], values[root]) == "");
            }
}

// ---------------------------------------------------------------- Task 5

TEST_CASE("task5: all GPUs have the sums") {
    for (int p = 1; p <= (tira::checked ? 5 : 8); ++p)
        for (const std::size_t n : {0uz, 1uz, 2uz, 7uz, 8uz, 1000uz, 100'003uz}) {
            CAPTURE(p);
            CAPTURE(n);
            Gpus gpus(p, n + static_cast<std::uint64_t>(p));
            std::vector<Numbers> values;
            Numbers want(n);
            for (int g = 0; g < p; ++g) {
                values.push_back(random_numbers(n, 0, ~0u, n + static_cast<std::uint64_t>(g)));
                for (auto [sum, x] : std::views::zip(want, values.back())) sum += x;
            }
            const std::vector<Numbers> got = in_a_program(gpus, values, [&](const Parts& parts) { all_reduce(gpus, parts); });
            for (int g = 0; g < p; ++g) CHECK(difference(got[g], want) == "");
        }
}

// ---------------------------------------------------------------- Task 6

namespace {

void kmeans_on_host(const Numbers& pixels, Numbers& colours, int rounds) {
    const auto part = [](std::uint32_t colour, int i) { return static_cast<int>(colour >> 8 * i & 255); };
    for (int round = 0; round < rounds; ++round) {
        std::vector<std::uint64_t> sums(4 * colours.size());
        for (const std::uint32_t p : pixels) {
            std::size_t nearest = 0;
            int best = 1 << 30;
            for (std::size_t c = 0; c < colours.size(); ++c) {
                int d = 0;
                for (int i = 0; i < 3; ++i) d += (part(p, i) - part(colours[c], i)) * (part(p, i) - part(colours[c], i));
                if (d < best) best = d, nearest = c;
            }
            for (int i = 0; i < 3; ++i) sums[4 * nearest + static_cast<std::size_t>(i)] += static_cast<std::uint64_t>(part(p, i));
            ++sums[4 * nearest + 3];
        }
        for (std::size_t c = 0; c < colours.size(); ++c) {
            const std::uint64_t count = sums[4 * c + 3];
            if (count == 0) continue;
            colours[c] = 0;
            for (std::size_t i = 0; i < 3; ++i) colours[c] |= static_cast<std::uint32_t>((sums[4 * c + i] + count / 2) / count) << 8 * i;
        }
    }
}

}  // namespace

TEST_CASE("task6: the colours are the same as on one processor") {
    REQUIRE_MESSAGE(Communicators::available(), "This computer has no NCCL. cpp/README.md says how to install it. Then run cmake --preset gpu --fresh again.");
    const std::size_t n = tira::checked ? 2'000 : 20'000;
    for (int p = 1; p <= (tira::checked ? 2 : 3); ++p) {
        CAPTURE(p);
        Gpus gpus(p, static_cast<std::uint64_t>(p));
        const Communicators communicators(gpus);
        for (const std::size_t k : {1uz, 5uz, 256uz})
            for (const int rounds : {0, 1, 4}) {
                CAPTURE(k);
                CAPTURE(rounds);
                std::vector<Numbers> pixels;
                Numbers all, want = random_numbers(k, 0, 0xffffff, k);
                for (int g = 0; g < p; ++g) {
                    pixels.push_back(random_numbers(g == 2 ? 0 : n + static_cast<std::size_t>(g), 0x204060, 0x80a0c0, k + static_cast<std::uint64_t>(g)));
                    all.insert(all.end(), pixels.back().begin(), pixels.back().end());
                }
                std::vector<cuda::device_buffer<std::uint32_t>> on_gpu;
                Parts parts;
                for (int g = 0; g < p; ++g) on_gpu.push_back(tira::to_gpu(gpus[g].stream, pixels[g]));
                for (auto& buffer : on_gpu) parts.push_back(buffer);
                const std::vector<Numbers> got = in_a_program(gpus, std::vector<Numbers>(static_cast<std::size_t>(p), want), [&](const Parts& colours) { kmeans(gpus, communicators, parts, colours, rounds); });
                kmeans_on_host(all, want, rounds);
                for (int g = 0; g < p; ++g) CHECK(difference(got[g], want) == "");
            }
    }
}

// ---------------------------------------------------------------- Task 7

namespace {

void check_sort_keys(const std::vector<Numbers>& values, std::uint64_t seed) {
    CAPTURE(values.size());
    CAPTURE(seed);
    Gpus gpus(static_cast<int>(values.size()), seed);
    Numbers want, together;
    for (const Numbers& part : values) want.insert(want.end(), part.begin(), part.end());
    std::ranges::sort(want);
    const std::vector<Numbers> got = in_a_program(gpus, values, [&](const Parts& parts) { sort_keys(gpus, parts); });
    for (const Numbers& part : got) together.insert(together.end(), part.begin(), part.end());
    CHECK(difference(together, want) == "");
}

}  // namespace

TEST_CASE("task7: random keys on up to 8 GPUs") {
    for (int p = 1; p <= (tira::checked ? 5 : 8); ++p) {
        std::vector<Numbers> values;
        for (int g = 0; g < p; ++g) values.push_back(random_numbers(50'000 + static_cast<std::size_t>(1000 * g), 0, ~0u, static_cast<std::uint64_t>(10 * p + g)));
        check_sort_keys(values, static_cast<std::uint64_t>(p));
    }
}

TEST_CASE("task7: parts of very different sizes, also empty ones") {
    const auto random = [](std::size_t n, std::uint64_t seed) { return random_numbers(n, 0, ~0u, seed); };
    check_sort_keys({random(0, 1), random(0, 2)}, 1);
    check_sort_keys({random(1, 1), random(0, 2), random(1, 3)}, 2);
    check_sort_keys({random(100'000, 1), random(3, 2), random(20'000, 3)}, 3);
    check_sort_keys({random(0, 1), random(50'000, 2), random(0, 3), random(1, 4)}, 4);
}

TEST_CASE("task7: many equal keys, and keys that are all on the wrong GPU") {
    const std::size_t n = 40'000;
    for (const int p : {2, 3, 4}) {
        const auto parts = [&](auto make) {
            std::vector<Numbers> values;
            for (int g = 0; g < p; ++g) values.push_back(make(static_cast<std::uint32_t>(g)));
            return values;
        };
        check_sort_keys(parts([&](std::uint32_t) { return Numbers(n, 5); }), 1);
        check_sort_keys(parts([&](std::uint32_t) { return Numbers(n, ~0u); }), 2);
        check_sort_keys(parts([&](std::uint32_t g) { return random_numbers(n, 0, 2, g); }), 3);
        check_sort_keys(parts([&](std::uint32_t g) { return random_numbers(n, ~0u - 1, ~0u, g); }), 4);
        check_sort_keys(parts([&](std::uint32_t g) { return random_numbers(n, 1000 * (10 - g), 1000 * (11 - g), g); }), 5);  // the largest keys are on GPU 0
        check_sort_keys(parts([&](std::uint32_t g) { return random_numbers(n, 1000 * g, 1000 * g + 999, g); }), 6);          // everything is in its place
    }
}

// ---------------------------------------------------------------- Task 8

TEST_CASE("task8: every plan brings all bytes to all GPUs") {
    for (int p = 1; p <= 33; ++p)
        for (const std::size_t bytes : {1uz, 2uz, 5uz, 1000uz, 100'000uz, 10'000'000uz, 1'000'000'000uz})
            for (const Link link : {Link{10e-6, 1 / 25e9}, Link{1e-6, 1 / 100e9}, Link{100e-6, 1 / 1e9}}) {
                CAPTURE(p);
                CAPTURE(bytes);
                double seconds = 0;
                CHECK_NOTHROW(seconds = plan_seconds(p, bytes, link, plan_broadcast(p, bytes, link)));
                if (p > 1) CHECK(seconds >= link.seconds(bytes));  // GPU 1 can't have the data earlier
            }
}

TEST_CASE("task8: the messages of a plan really bring the data to all GPUs") {
    for (const int p : {2, 3, 4, 6}) {
        for (const std::size_t n : {1uz, 1000uz, 200'000uz}) {
            CAPTURE(p);
            CAPTURE(n);
            Gpus gpus(p, n + static_cast<std::uint64_t>(p));
            std::vector<Numbers> values;
            for (int g = 0; g < p; ++g) values.push_back(random_numbers(n, 0, ~0u, static_cast<std::uint64_t>(g)));
            const std::size_t bytes = n * sizeof(std::uint32_t);
            const std::vector<Numbers> got = in_a_program(gpus, values, [&](const Parts& parts) {
                gpus.sync();
                std::vector<cuda::event> arrived;  // arrived[i] happens after message i
                std::vector<Message> plan = plan_broadcast(p, bytes, Link{});
                for (std::size_t i = 0; i < plan.size(); ++i) {
                    const Message& m = plan[i];
                    cuda::stream_ref link = gpus[m.from].link;
                    for (std::size_t j = 0; j < i; ++j) {  // RAW, WAW, and WAR byte-range dependencies
                        const bool overlap = plan[j].first < m.first + m.bytes && m.first < plan[j].first + plan[j].bytes;
                        if ((plan[j].to == m.from || plan[j].to == m.to || plan[j].from == m.to) && overlap) link.wait(arrived[j]);
                    }
                    const auto memory = [&](int g) { return span<std::byte>(reinterpret_cast<std::byte*>(parts[g].data()) + m.first, m.bytes); };
                    gpus.copy(m.from, m.to, memory(m.from), memory(m.to));
                    arrived.push_back(link.record_event());
                }
                gpus.sync();
            });
            for (int g = 0; g < p; ++g) CHECK(difference(got[g], values[0]) == "");
        }
    }
}
