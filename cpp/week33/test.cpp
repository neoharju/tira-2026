// Tests for week 33. Run the tests of one task with: ./w33_test -tc="task4*"
// Task 6 uses your transpose8 of task 5.
#include <doctest/doctest.h>
#include <omp.h>
#include <sched.h>

#include <algorithm>
#include <bit>
#include <cmath>
#include <limits>
#include <numeric>
#include <random>
#include <stdexcept>
#include <vector>

#include "machine.hpp"
#include "task1_measure.hpp"
#include "tasks.hpp"
#include "tira.hpp"
#include "workload.hpp"

using namespace w33;

namespace {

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

// A clock and a function for measure(): the clock shows cost seconds for each
// call of the function, and bump[k] more seconds from its read number k on.
struct FakeTime {
    double cost = 0;
    std::vector<double> bump;
    std::uint64_t calls = 0;
    std::size_t reads = 0;
    double offset = 0;

    double now() {
        if (reads < bump.size()) offset += bump[reads];
        ++reads;
        return static_cast<double>(calls) * cost + offset;
    }
};

Measurement measure_fake(FakeTime& t, const Options& options) {
    return measure([&] { return t.now(); }, [&] { ++t.calls; }, options);
}

// True if the two arrays have the same bits (0.0 and -0.0 are different).
bool same_bits(std::span<const float> a, std::span<const float> b) {
    return std::ranges::equal(a, b, [](float x, float y) { return std::bit_cast<std::uint32_t>(x) == std::bit_cast<std::uint32_t>(y); });
}

// floor(log2(x)) for a power of two.
int log2_of(std::uint64_t x) { return std::countr_zero(x); }

// A server with a clock that only the test moves: request i takes service[i].
struct SimServer final : Server {
    std::vector<std::uint64_t> service;
    std::uint64_t clock = 0;
    std::vector<std::uint64_t> waits;  // the times of the calls of wait_until
    std::vector<std::uint64_t> sends;  // the clock at each request
    std::uint64_t next = 0;
    bool in_order = true;

    std::uint64_t now() override { return clock; }
    void wait_until(std::uint64_t time) override {
        waits.push_back(time);
        clock = std::max(clock, time);
    }
    void request(std::uint64_t i) override {
        in_order = in_order && i == next && i < service.size();
        ++next;
        sends.push_back(clock);
        if (i < service.size()) clock += service[i];
    }
};

// The latencies of an open-loop run: request i is planned for start + i *
// interval, it starts when the request before it is done, and its latency
// counts from the planned time.
std::vector<std::uint64_t> open_loop_latencies(std::span<const std::uint64_t> service, std::uint64_t start, std::uint64_t interval) {
    std::vector<std::uint64_t> latency;
    std::uint64_t clock = start;
    for (std::size_t i = 0; i < service.size(); ++i) {
        const std::uint64_t planned = start + i * interval;
        clock = std::max(clock, planned) + service[i];
        latency.push_back(clock - planned);
    }
    return latency;
}

// A trainer that counts what the training run executes.
struct CountingTrainer final : Trainer {
    Value run(std::span<const Instr> code, std::span<const Row> rows) override {
        if (!valid(code)) throw std::invalid_argument("the program is not valid");
        return vm_count::run(code, rows);
    }
};

struct Shares {
    std::array<double, op_count> ops{};
    double rare = 0;
    double total = 0;
};

// What vm_count::run executed in f(), as shares of all executed operations.
template <class F>
Shares shares_of(F f) {
    const vm_count::Counts before = vm_count::counts;
    f();
    Shares s;
    for (std::size_t i = 0; i < s.ops.size(); ++i) {
        s.ops[i] = static_cast<double>(vm_count::counts.ops[i] - before.ops[i]);
        s.total += s.ops[i];
    }
    if (s.total > 0) {
        for (double& x : s.ops) x /= s.total;
        s.rare = static_cast<double>(vm_count::counts.rare - before.rare) / s.total;
    }
    return s;
}

// The production of the benchmark, with other seeds.
void run_production(RunFn run) {
    for (std::uint64_t i = 0; i < 300; ++i) {
        const std::vector<Row> rows = make_rows(Mix::production, 512, 40'000 + i);
        tira::keep(run(make_program(Mix::production, 16 + i % 33, 50'000 + i), rows));
    }
}

}  // namespace

// ---------------------------------------------------------------- Task 1

TEST_CASE("task1: summarize") {
    CHECK(summarize({}) == Summary{});

    const std::vector<double> one = {5};
    CHECK(summarize(one) == Summary{5, 5, 5, 5, 5});

    const std::vector<double> four = {4, 1, 3, 2};  // not sorted
    const Summary s = summarize(four);
    CHECK(s.min == 1);
    CHECK(s.p25 == doctest::Approx(1.75));
    CHECK(s.median == doctest::Approx(2.5));
    CHECK(s.p75 == doctest::Approx(3.25));
    CHECK(s.max == 4);
    CHECK(s.spread() == doctest::Approx(0.6));

    // One slow sample moves the maximum, not the median.
    const std::vector<double> outlier = {10, 10, 11, 10, 900, 10, 11, 10, 10};
    const Summary o = summarize(outlier);
    CHECK(o.median == 10);
    CHECK(o.max == 900);
    CHECK(o.spread() == doctest::Approx(0.1));

    std::mt19937_64 rng(331);
    for (std::size_t n : {2, 3, 5, 8, 15, 16, 100, 1001}) {
        std::vector<double> v(n);
        for (double& x : v) x = static_cast<double>(rng() % 100000) / 7.0;
        const Summary got = summarize(v);
        std::vector<double> sorted = v;
        std::ranges::sort(sorted);
        CAPTURE(n);
        CHECK(got.min == sorted.front());
        CHECK(got.max == sorted.back());
        CHECK(got.p25 == doctest::Approx(tira::detail::percentile(v, 0.25)).epsilon(1e-12));
        CHECK(got.median == doctest::Approx(tira::detail::percentile(v, 0.5)).epsilon(1e-12));
        CHECK(got.p75 == doctest::Approx(tira::detail::percentile(v, 0.75)).epsilon(1e-12));
    }
}

TEST_CASE("task1: pin_to_cpu") {
    cpu_set_t before;
    CPU_ZERO(&before);
    REQUIRE(sched_getaffinity(0, sizeof before, &before) == 0);

    int pinned = 0;
    for (int cpu = 0; cpu < CPU_SETSIZE; ++cpu) {
        if (!CPU_ISSET(cpu, &before)) continue;
        CAPTURE(cpu);
        REQUIRE(pin_to_cpu(cpu));
        CHECK(sched_getcpu() == cpu);
        cpu_set_t now;
        CPU_ZERO(&now);
        REQUIRE(sched_getaffinity(0, sizeof now, &now) == 0);
        CHECK(CPU_COUNT(&now) == 1);
        CHECK(CPU_ISSET(cpu, &now));
        ++pinned;
        // Give the thread its CPUs back, so that the next round starts as this one.
        REQUIRE(sched_setaffinity(0, sizeof before, &before) == 0);
    }
    CHECK(pinned >= 1);

    // A CPU that does not exist: false, and nothing changes.
    CHECK_FALSE(pin_to_cpu(-1));
    CHECK_FALSE(pin_to_cpu(CPU_SETSIZE));
    CHECK_FALSE(pin_to_cpu(CPU_SETSIZE + 100));
    CHECK_FALSE(pin_to_cpu(std::numeric_limits<int>::max()));
    cpu_set_t after;
    CPU_ZERO(&after);
    REQUIRE(sched_getaffinity(0, sizeof after, &after) == 0);
    CHECK(CPU_EQUAL(&before, &after));
}

TEST_CASE("task1: measure finds the batch and takes the samples") {
    struct Case {
        double cost, min_sample;
        int warmup, samples;
        std::uint64_t batch;
    };
    // The costs are powers of two, so that each product is exact.
    const double ns128 = 1.0 / (1 << 23);  // about 119 ns
    for (const Case& c : {Case{ns128, 1.0 / 1024, 3, 15, 8192},  // 8192 calls take 1/1024 s: just enough
                          Case{ns128, 1.0 / 1000, 3, 15, 16384},
                          Case{1.0 / 1024, 1.0 / 256, 0, 5, 4},
                          Case{1.0 / 64, 1.0 / 1024, 2, 7, 1},  // one call is long enough
                          Case{ns128, 1.0 / 1024, 5, 1, 8192},
                          Case{ns128, 1.0 / 1024, 1, 0, 8192}}) {
        CAPTURE(c.cost);
        CAPTURE(c.min_sample);
        CAPTURE(c.samples);
        FakeTime t;
        t.cost = c.cost;
        // Noise: the sample j takes j * 1/4096 s longer than its calls.
        const std::size_t first_sample_read = 2 * static_cast<std::size_t>(log2_of(c.batch) + 1);
        t.bump.assign(first_sample_read + 2 * static_cast<std::size_t>(c.samples), 0.0);
        for (int j = 0; j < c.samples; ++j) t.bump[first_sample_read + 2 * static_cast<std::size_t>(j) + 1] = j / 4096.0;

        const Measurement m = measure_fake(t, {.warmup = c.warmup, .samples = c.samples, .min_sample_seconds = c.min_sample});

        CHECK(m.batch == c.batch);
        REQUIRE(m.seconds.size() == static_cast<std::size_t>(c.samples));
        for (int j = 0; j < c.samples; ++j)
            CHECK(m.seconds[static_cast<std::size_t>(j)] ==
                  doctest::Approx(c.cost + j / 4096.0 / static_cast<double>(c.batch)).epsilon(1e-9));
        CHECK(m.summary == summarize(m.seconds));
        // The warm-up, the batches 1, 2, 4, ..., batch of the search, and the samples.
        CHECK(t.calls == static_cast<std::uint64_t>(c.warmup) + (2 * c.batch - 1) + static_cast<std::uint64_t>(c.samples) * c.batch);
        // Two reads of the clock for each batch, and no other reads.
        CHECK(t.reads == first_sample_read + 2 * static_cast<std::size_t>(c.samples));
    }
}

TEST_CASE("task1: measure with the real clock") {
    volatile std::uint64_t sink = 0;
    const Measurement m = measure(steady_now, [&] { sink = sink + multiply_chain(20, sink + 1); },
                                  {.warmup = 2, .samples = 5, .min_sample_seconds = 2e-4});
    CHECK(std::has_single_bit(m.batch));
    CHECK(m.batch >= 2);  // 20 multiplications are much shorter than 0.2 ms
    REQUIRE(m.seconds.size() == 5);
    for (double s : m.seconds) {
        CHECK(s > 0);
        CHECK(s < 1e-3);
    }
    CHECK(m.summary.min <= m.summary.median);
    CHECK(m.summary.median <= m.summary.max);
}

// ---------------------------------------------------------------- Task 2

TEST_CASE("task2: the buckets of the histogram") {
    using H = LatencyHistogram;
    REQUIRE(H::buckets == 2240);
    CHECK(H::index_of(0) == 0);
    CHECK(H::index_of(127) == 127);
    CHECK(H::index_of(128) == 128);
    CHECK(H::index_of(129) == 128);
    CHECK(H::index_of(130) == 129);
    CHECK(H::index_of(255) == 191);
    CHECK(H::index_of(256) == 192);
    CHECK(H::index_of(259) == 192);
    CHECK(H::index_of(260) == 193);
    CHECK(H::index_of(1'000'000) == 128 + (19 - 7) * 64 + (1'000'000 >> 13) - 64);
    CHECK(H::index_of((std::uint64_t{1} << 40) - 1) == H::buckets - 1);
    CHECK(H::index_of(std::uint64_t{1} << 40) == H::buckets - 1);
    CHECK(H::index_of(std::numeric_limits<std::uint64_t>::max()) == H::buckets - 1);

    CHECK(H::highest_value_of(0) == 0);
    CHECK(H::highest_value_of(127) == 127);
    CHECK(H::highest_value_of(128) == 129);
    CHECK(H::highest_value_of(191) == 255);
    CHECK(H::highest_value_of(192) == 259);
    CHECK(H::highest_value_of(H::buckets - 1) == (std::uint64_t{1} << 40) - 1);

    // The buckets divide the numbers below 2^40 without a gap, in sequence, and
    // a bucket is at most 1/64 of its smallest value wide.
    std::uint64_t first = 0;  // the smallest value of the bucket i
    bool ok = true;
    for (std::size_t i = 0; i < H::buckets; ++i) {
        const std::uint64_t last = H::highest_value_of(i);
        ok = ok && last >= first && H::index_of(first) == i && H::index_of(last) == i;
        ok = ok && (i == 0 || H::index_of(first - 1) == i - 1);
        ok = ok && (last - first + 1 <= std::max<std::uint64_t>(1, first / 64));
        if (!ok) {
            FAIL_CHECK("the bucket " << i << " is not correct");
            break;
        }
        first = last + 1;
    }
    CHECK(first == std::uint64_t{1} << 40);

    std::mt19937_64 rng(336);
    for (int i = 0; i < 100000; ++i) {
        const std::uint64_t v = rng() >> (rng() % 64);
        const std::size_t b = H::index_of(v);
        if (b >= H::buckets || (v < (std::uint64_t{1} << 40) && H::highest_value_of(b) < v)) {
            FAIL_CHECK("the value " << v << " is not in its bucket");
            break;
        }
    }
}

TEST_CASE("task2: percentiles of the histogram") {
    LatencyHistogram empty;
    CHECK(empty.count() == 0);
    CHECK(empty.max() == 0);
    CHECK(empty.percentile(50) == 0);

    std::mt19937_64 rng(3360);
    std::lognormal_distribution<double> latency(11.0, 1.5);  // a median of 60 microseconds, and a long tail
    for (std::size_t n : {1, 2, 3, 10, 1000, 1001, 10000, 54321}) {
        CAPTURE(n);
        LatencyHistogram h;
        baseline::SortedLatencies exact;
        for (std::size_t i = 0; i < n; ++i) {
            const auto v = static_cast<std::uint64_t>(latency(rng)) + (i % 7 == 0 ? i % 200 : 0);  // small values too
            h.record(v);
            exact.record(v);
        }
        CHECK(h.count() == n);
        CHECK(h.max() == exact.max());
        CHECK(h.percentile(100) == exact.max());
        for (double p : {0.0, 1.0, 10.0, 25.0, 50.0, 75.0, 90.0, 99.0, 99.9, 100.0}) {
            CAPTURE(p);
            const std::uint64_t want = exact.percentile(p);
            const std::uint64_t got = h.percentile(p);
            CHECK(got >= want);
            CHECK(got <= want + want / 64);  // at most 1/64 too high
            CHECK(got <= h.max());
        }
    }

    // Small values are exact.
    LatencyHistogram small;
    for (std::uint64_t v = 1; v <= 100; ++v) small.record(v);
    CHECK(small.percentile(0) == 1);
    CHECK(small.percentile(1) == 1);
    CHECK(small.percentile(50) == 50);
    CHECK(small.percentile(75) == 75);
    CHECK(small.percentile(100) == 100);

    // The rank is exact. In double, ceil(99.9 / 100 * 1000) is 1000.
    CHECK(percentile_rank(99.9, 1000) == 999);
    CHECK(percentile_rank(99.9, 10000) == 9990);
    CHECK(percentile_rank(99, 100) == 99);
    CHECK(percentile_rank(50, 3) == 2);
    CHECK(percentile_rank(0, 7) == 1);
    CHECK(percentile_rank(100, 7) == 7);
    LatencyHistogram thousand;  // 999 is the highest value of its bucket, and 1000 is the maximum
    for (std::uint64_t v = 1; v <= 1000; ++v) thousand.record(v);
    CHECK(thousand.percentile(99.9) == 999);

    // A value of more than 18 minutes goes into the last bucket, and max() is exact.
    LatencyHistogram large;
    large.record(5);
    large.record(std::uint64_t{1} << 50);
    CHECK(large.count() == 2);
    CHECK(large.max() == std::uint64_t{1} << 50);
    CHECK(large.percentile(50) == 5);
    CHECK(large.percentile(100) == (std::uint64_t{1} << 40) - 1);
}

TEST_CASE("task2: the open loop measures from the planned time") {
    const std::uint64_t us = 1000, ms = 1'000'000;
    std::mt19937_64 rng(3361);

    struct Case {
        std::vector<std::uint64_t> service;
        std::uint64_t interval;
    };
    std::vector<Case> cases;
    cases.push_back({std::vector<std::uint64_t>(50, 100 * us), ms});  // a fast server: each request waits for its planned time
    Case stall{std::vector<std::uint64_t>(200, 100 * us), ms};        // one request takes 50 ms: 55 requests are late
    stall.service[20] = 50 * ms;
    cases.push_back(stall);
    cases.push_back({std::vector<std::uint64_t>(100, 2 * ms), ms});  // a server that is too slow: the queue grows
    Case random{std::vector<std::uint64_t>(500), 300 * us};
    for (auto& s : random.service) s = 50 * us + rng() % (400 * us) + (rng() % 50 == 0 ? 5 * ms : 0);
    cases.push_back(random);
    cases.push_back({{}, ms});
    cases.push_back({{7 * ms}, ms});

    for (const Case& c : cases) {
        CAPTURE(c.service.size());
        CAPTURE(c.interval);
        SimServer server;
        server.service = c.service;
        server.clock = 5 * ms + 123;  // the clock does not start at 0
        const std::uint64_t start = server.clock;

        LatencyHistogram got;
        run_open_loop(server, c.service.size(), c.interval, got);

        CHECK(server.in_order);
        REQUIRE(server.sends.size() == c.service.size());
        // No request starts before its planned time.
        bool early = false;
        for (std::size_t i = 0; i < server.sends.size(); ++i) early = early || server.sends[i] < start + i * c.interval;
        CHECK_FALSE(early);

        LatencyHistogram want;
        for (std::uint64_t latency : open_loop_latencies(c.service, start, c.interval)) want.record(latency);
        CHECK(got.count() == want.count());
        CHECK(got.max() == want.max());
        bool same = true;
        for (double p = 0; p <= 100; p += 0.25) same = same && got.percentile(p) == want.percentile(p);
        CHECK_MESSAGE(same, "the latencies must count from the planned times start + i * interval");
    }
}

// ---------------------------------------------------------------- Task 3

TEST_CASE("task3: the sum of whole numbers is exact") {
    std::mt19937_64 rng(332);
    std::vector<std::size_t> sizes;
    for (std::size_t n = 0; n <= 140; ++n) sizes.push_back(n);
    for (std::size_t n : {255, 256, 257, 1000, 4096, 4099, 100003}) sizes.push_back(n);

    for (std::size_t n : sizes) {
        CAPTURE(n);
        // The values are so small that each partial sum is exact in a float:
        // then each sequence of the additions gives the same result.
        const int limit = n > 10000 ? 100 : 1000;
        std::vector<float> v(n + 1);  // exactly n values after the first: a read past the end is an error
        double want = 0;
        for (std::size_t i = 1; i <= n; ++i) {
            v[i] = static_cast<float>(static_cast<int>(rng() % static_cast<std::uint64_t>(2 * limit + 1)) - limit);
            want += v[i];
        }
        CHECK(sum(std::span<const float>(v).subspan(1)) == static_cast<float>(want));
    }
}

TEST_CASE("task3: the sum of other numbers is near the exact sum") {
    std::mt19937_64 rng(3320);
    std::uniform_real_distribution<float> dist(-1.0f, 1.0f);
    for (std::size_t n : {1, 7, 8, 9, 63, 64, 65, 100, 1000, 5000}) {
        CAPTURE(n);
        std::vector<float> v(n);
        double want = 0, size = 0;
        for (float& x : v) {
            x = dist(rng);
            want += x;
            size += std::fabs(x);
        }
        CHECK(std::fabs(static_cast<double>(sum(v)) - want) <= 1e-3 * size);
    }
    const std::vector<float> big = {1e30f, 1.0f, -1e30f};
    CHECK(std::isfinite(sum(big)));
}

// ---------------------------------------------------------------- Task 4

TEST_CASE("task4: partition") {
    std::mt19937_64 rng(333);
    constexpr std::int32_t lowest = std::numeric_limits<std::int32_t>::min();
    constexpr std::int32_t highest = std::numeric_limits<std::int32_t>::max();

    const auto check = [](std::vector<std::int32_t> v, std::int32_t pivot) {
        std::vector<std::int32_t> sorted = v;
        std::ranges::sort(sorted);
        const auto want = static_cast<std::size_t>(std::ranges::lower_bound(sorted, pivot) - sorted.begin());

        const std::size_t k = partition(v, pivot);

        CAPTURE(v.size());
        CAPTURE(pivot);
        REQUIRE(k == want);
        CHECK(std::all_of(v.begin(), v.begin() + static_cast<std::ptrdiff_t>(k), [=](std::int32_t x) { return x < pivot; }));
        CHECK(std::all_of(v.begin() + static_cast<std::ptrdiff_t>(k), v.end(), [=](std::int32_t x) { return x >= pivot; }));
        std::ranges::sort(v);
        CHECK(v == sorted);  // the same values as before
    };

    std::vector<std::size_t> sizes;
    for (std::size_t n = 0; n <= 70; ++n) sizes.push_back(n);
    for (std::size_t n : {1000, 4097, 65537}) sizes.push_back(n);

    for (std::size_t n : sizes) {
        std::vector<std::int32_t> v(n);
        for (auto& x : v) x = static_cast<std::int32_t>(rng() % 21) - 10;  // many equal values
        for (std::int32_t pivot : {-11, -10, -3, 0, 4, 10, 11}) check(v, pivot);
        check(v, lowest);
        check(v, highest);

        for (auto& x : v) x = static_cast<std::int32_t>(rng());  // all 32 bits
        check(v, 0);
        check(v, static_cast<std::int32_t>(rng()));
        if (n > 0) {
            v[0] = lowest;
            v[n - 1] = highest;
            v[n / 2] = highest;
        }
        check(v, lowest);
        check(v, lowest + 1);
        check(v, highest);

        std::ranges::sort(v);
        check(v, n > 0 ? v[n / 2] : 0);
        std::ranges::reverse(v);
        check(v, n > 0 ? v[n / 3] : 0);
        std::ranges::fill(v, 7);
        check(v, 7);
        check(v, 8);
    }
}

// ---------------------------------------------------------------- Task 5

TEST_CASE("task5: transpose8") {
    std::mt19937_64 rng(334);
    for (std::size_t in_stride : {8, 9, 13, 64}) {
        for (std::size_t out_stride : {8, 11, 40}) {
            CAPTURE(in_stride);
            CAPTURE(out_stride);
            // Exactly the values that the function can use: the last row has
            // only 8 values, and a read or a write past them is an error.
            std::vector<float> in(7 * in_stride + 8), out(7 * out_stride + 8, -1.0f);
            for (float& x : in) x = static_cast<float>(rng() % 100000);

            transpose8(in.data(), in_stride, out.data(), out_stride);

            bool ok = true;
            for (std::size_t r = 0; r < 8; ++r)
                for (std::size_t c = 0; c < 8; ++c) ok = ok && out[r * out_stride + c] == in[c * in_stride + r];
            CHECK_MESSAGE(ok, "value c of output row r must be value r of input row c");

            bool gaps = true;  // the values between the rows of the output stay as they were
            for (std::size_t r = 0; r < 7; ++r)
                for (std::size_t c = 8; c < out_stride; ++c) gaps = gaps && out[r * out_stride + c] == -1.0f;
            CHECK_MESSAGE(gaps, "the function must write only the 8 x 8 values of the output");
        }
    }
}

// ---------------------------------------------------------------- Task 6

TEST_CASE("task6: transpose") {
    std::mt19937_64 rng(335);
    struct Shape {
        std::size_t rows, cols;
    };
    for (const Shape& s : {Shape{0, 0},   Shape{0, 5},    Shape{5, 0},    Shape{1, 1},    Shape{1, 17},   Shape{17, 1},  Shape{7, 7},
                           Shape{8, 8},   Shape{9, 9},    Shape{8, 16},   Shape{16, 8},   Shape{15, 33},  Shape{33, 15}, Shape{64, 64},
                           Shape{65, 63}, Shape{63, 65},  Shape{100, 37}, Shape{37, 100}, Shape{128, 72}, Shape{130, 129},
                           Shape{257, 300}, Shape{300, 257}, Shape{1, 1000}, Shape{1000, 3}, Shape{71, 513}}) {
        CAPTURE(s.rows);
        CAPTURE(s.cols);
        std::vector<float> in(s.rows * s.cols), got(s.rows * s.cols, -1.0f), want(s.rows * s.cols);
        for (float& x : in) x = static_cast<float>(rng() % 1000000);

        baseline::transpose(in, want, s.rows, s.cols);
        transpose(in, got, s.rows, s.cols);

        CHECK(got == want);
    }
}

// ---------------------------------------------------------------- Task 7

TEST_CASE("task7: the training run looks like production") {
    CountingTrainer trainer;
    const Shares training = shares_of([&] { train(trainer); });
    const Shares production = shares_of([] { run_production(vm_count::run); });
    REQUIRE(production.total > 1e6);

    // Enough work for stable counts, and not so much that the build is slow.
    CHECK_MESSAGE(training.total >= 2e6, "the training run executes only " << training.total << " operations");
    CHECK_MESSAGE(training.total <= 5e8, "the training run executes " << training.total << " operations: too many");

    // The distance between the two mixes of operations: half of the sum of the
    // differences of the shares. 0 is the same mix, and 1 is no operation in common.
    double distance = 0;
    for (std::size_t i = 0; i < training.ops.size(); ++i) distance += std::fabs(training.ops[i] - production.ops[i]) / 2;
    CHECK_MESSAGE(distance <= 0.05, "the mix of operations is " << distance << " away from production (at most 0.05)");

    // The rare paths (a saturated result, a division by 0, a large shift) must be as rare as in production.
    CHECK_MESSAGE(std::fabs(training.rare - production.rare) <= 0.01,
                  "the rare paths are " << training.rare << " of the operations, and " << production.rare << " in production");
}

TEST_CASE("task7: the interpreter and its programs (given code)") {
    for (std::uint64_t seed = 0; seed < 50; ++seed) {
        for (Mix mix : {Mix::production, Mix::selftest}) {
            const auto code = make_program(mix, 1 + seed % 48, seed);
            REQUIRE(valid(code));
            const auto rows = make_rows(mix, 64, seed);
            CHECK(vm_plain::run(code, rows) == vm_count::run(code, rows));
        }
    }
    std::vector<Instr> code = {{Op::col, 1, 0, 0, 0}, {Op::imm, 2, 0, 0, 5}, {Op::mul, 0, 1, 2, 0}, {Op::halt, 0, 0, 0, 0}};
    const std::vector<Row> rows = {{1, 0, 0, 0}, {10, 0, 0, 0}, {-3, 0, 0, 0}};
    CHECK(vm_plain::run(code, rows) == 5 + 50 - 15);
    CHECK(valid(code));
    code.back().op = Op::add;  // no halt at the end
    CHECK_FALSE(valid(code));
    CHECK_FALSE(valid({}));
    CHECK_FALSE(valid(std::vector<Instr>{{Op::jmp, 0, 0, 0, 0}, {Op::halt, 0, 0, 0, 0}}));  // a jump to itself
    CHECK_FALSE(valid(std::vector<Instr>{{Op::col, 0, 4, 0, 0}, {Op::halt, 0, 0, 0, 0}}));  // no column 4
    CHECK_FALSE(valid(std::vector<Instr>{{Op::add, 8, 0, 0, 0}, {Op::halt, 0, 0, 0, 0}}));  // no register 8
}

// ---------------------------------------------------------------- Task 8

TEST_CASE("task8: the polynomial is exactly the polynomial of the baseline") {
    with_thread_counts([] {
        std::mt19937_64 rng(338);
        std::uniform_real_distribution<float> value(-1.5f, 1.5f);
        for (std::size_t terms : {0, 1, 2, 3, 4, 8, 17, 33}) {
            std::vector<float> coeff(terms);
            for (float& c : coeff) c = value(rng);
            for (std::size_t n : {0, 1, 2, 7, 8, 9, 15, 16, 17, 31, 33, 100, 1000, 20003}) {
                CAPTURE(terms);
                CAPTURE(n);
                std::vector<float> x(n), got(n, -7.0f), want(n);
                for (float& v : x) v = value(rng);

                baseline::poly_eval(x, coeff, want);
                poly_eval(x, coeff, got);

                // Bit for bit: the fused multiply-add gives one correct result.
                CHECK(same_bits(got, want));
            }
        }
    });
}
