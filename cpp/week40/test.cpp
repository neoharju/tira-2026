// Tests of the harness. This file is given.
#include <doctest/doctest.h>

#include <algorithm>
#include <cmath>
#include <format>
#include <functional>
#include <memory>
#include <mutex>
#include <numeric>
#include <optional>
#include <random>
#include <span>
#include <stdexcept>
#include <string>
#include <vector>

#include "dispatcher.hpp"
#include "histogram.hpp"
#include "links/parts.hpp"
#include "load.hpp"
#include "profiler.hpp"
#include "service.hpp"
#include "system.hpp"
#include "test_tools.hpp"
#include "tira.hpp"
#include "usage.hpp"

#if defined(__SANITIZE_THREAD__)
#define W40_TSAN 1
#elif defined(__has_feature)
#if __has_feature(thread_sanitizer)
#define W40_TSAN 1
#endif
#endif

using namespace w40;

namespace {

// A service for the tests. The function decides what happens to a request.
struct Twice final : Service<int, int> {
    std::function<void(Request&)> how;
    explicit Twice(std::function<void(Request&)> f) : how(std::move(f)) {}
    void submit(Request& r) override { how(r); }
};
using IntRequest = Twice::Request;

std::vector<IntRequest> numbered(std::size_t n) {
    std::vector<IntRequest> requests(n);
    for (int i = 0; auto& r : requests) r.question = i++;
    return requests;
}

double exact_percentile(std::vector<std::uint64_t> v, double p) {
    std::ranges::sort(v);
    const auto milli = static_cast<std::uint64_t>(std::llround(std::clamp(p, 0.0, 100.0) * 1000));
    const std::uint64_t n = v.size();
    const std::uint64_t rank = std::max<std::uint64_t>(1, n / 100'000 * milli + (n % 100'000 * milli + 99'999) / 100'000);
    return static_cast<double>(v[static_cast<std::size_t>(rank) - 1]);
}

}  // namespace

TEST_CASE("harness: the histogram knows each percentile up to the width of a bucket") {
    std::mt19937_64 rng(1);
    for (const double octaves : {3.0, 12.0, 33.0}) {
        std::vector<std::uint64_t> values;
        LatencyHistogram whole, left, right;
        for (int i = 0; i < 20'000; ++i) {
            const auto ns = static_cast<std::uint64_t>(std::exp2(std::uniform_real_distribution<>(1, 1 + octaves)(rng)));
            values.push_back(ns);
            whole.record(ns);
            (i % 3 ? left : right).record(ns);
        }
        left.add(right);
        CHECK(whole.count() == values.size());
        CHECK(whole.max() == std::ranges::max(values));
        for (const double p : {0.1, 1.0, 25.0, 50.0, 90.0, 99.0, 99.9, 99.99, 100.0}) {
            const double exact = exact_percentile(values, p);
            CHECK(whole.percentile(p) >= exact * 0.999);
            CHECK(whole.percentile(p) <= exact * 1.023 + 1);
            CHECK(left.percentile(p) == whole.percentile(p));
        }
    }
    CHECK(LatencyHistogram{}.percentile(99) == 0);
    LatencyHistogram ends;
    for (const std::uint64_t ns : {std::uint64_t{0}, std::uint64_t{1}, ~std::uint64_t{0}}) ends.record(ns);
    CHECK(ends.count() == 3);
    CHECK(ends.percentile(100) > 1e12);
}

TEST_CASE("harness: Poisson arrivals have the right rate and the right variance") {
    const double rate = 50'000, seconds = 4;
    const std::vector<std::uint64_t> times = poisson_arrivals(rate, seconds, 7);
    CHECK(std::ranges::is_sorted(times));
    CHECK(times.back() < 4'000'000'000);
    CHECK(static_cast<double>(times.size()) == doctest::Approx(rate * seconds).epsilon(0.01));
    // The number of arrivals in a millisecond has the mean 50, and in a Poisson process also the variance 50.
    std::vector<double> in_ms(4000);
    for (const std::uint64_t t : times) ++in_ms[t / 1'000'000];
    const double mean = std::accumulate(in_ms.begin(), in_ms.end(), 0.0) / 4000;
    double variance = 0;
    for (const double x : in_ms) variance += (x - mean) * (x - mean) / 4000;
    CHECK(variance / mean > 0.9);
    CHECK(variance / mean < 1.1);
    CHECK(poisson_arrivals(rate, seconds, 7) == times);
    CHECK(poisson_arrivals(rate, seconds, 8) != times);
}

TEST_CASE("harness: the open loop counts the time that a request waits for the client") {
    // At one moment, submit() needs 60 ms. All requests of these 60 ms are late,
    // although the service answers each of them at once.
    int n = 0;
    Twice service([&](IntRequest& r) {
        if (++n == 500) std::this_thread::sleep_for(std::chrono::milliseconds(60));
        r.answer = 2 * r.question;
        r.reply();
    });
    const Load load{.rate = 5000, .seconds = 0.4, .warmup = 0, .seed = 3};
    const auto arrivals = poisson_arrivals(load.rate, load.seconds, load.seed);
    std::vector<IntRequest> requests = numbered(arrivals.size());
    const Result result = run_open_loop(service, std::span(requests), std::span<const std::uint64_t>(arrivals), load);
    CHECK(result.requests == arrivals.size());
    CHECK(result.answered == arrivals.size());
    CHECK(result.pending == 0);
    const auto late = std::ranges::count_if(requests, [](const auto& r) { return r.finished - r.planned > 30'000'000; });
    CHECK(late >= 100);  // about 150 requests come in the first half of the 60 ms
    CHECK(result.latency.percentile(100 - 100.0 * 100 / static_cast<double>(arrivals.size())) > 25e6);
    CHECK(result.delay.max() > 50'000'000);
    CHECK(std::ranges::all_of(requests, [](const auto& r) { return r.answer == 2 * r.question; }));
}

#ifdef __SANITIZE_ADDRESS__  // the preset debug
TEST_CASE("harness: after its reply, a service cannot read the request any more") {
    const auto closed = [](const IntRequest& r) { return __asan_address_is_poisoned(&r.question) && __asan_address_is_poisoned(&r.answer); };
    for (const bool answered : {true, false}) {
        IntRequest r;
        CHECK_FALSE(closed(r));
        if (answered) r.reply();
        else r.reject();
        CHECK(closed(r));
        CHECK(r.done());  // now the client knows it, so the request belongs to the client again
        CHECK_FALSE(closed(r));
    }
}
#endif

TEST_CASE("harness: a request without an answer is lost, and nobody hides it") {
    std::vector<IntRequest*> kept;
    Twice service([&](IntRequest& r) {
        if (r.question % 10 == 0) kept.push_back(&r);
        else if (r.question % 10 == 1) r.reject();
        else r.reply();
    });
    const Load load{.rate = 2000, .seconds = 0.1, .warmup = 0, .patience = 0.05, .seed = 4};
    const auto arrivals = poisson_arrivals(load.rate, load.seconds, load.seed);
    std::vector<IntRequest> requests = numbered(arrivals.size());
    const Result result = run_open_loop(service, std::span(requests), std::span<const std::uint64_t>(arrivals), load);
    CHECK(result.requests == result.answered + result.rejected + result.lost);
    CHECK(result.lost >= kept.size());
    CHECK(result.pending == kept.size());
    CHECK(result.rejected > 0);
    CHECK(result.latency.count() == result.answered + result.lost);
    CHECK(result.latency.percentile(100) >= 50e6);  // the lost ones waited at least for the patience of the clients
    for (IntRequest* r : kept) r->reject();
    CHECK(std::ranges::all_of(requests, &IntRequest::done));
}

TEST_CASE("harness: the closed loop sends each request one time") {
    std::atomic<int> calls{0};
    Dispatcher<IntRequest> dispatcher(3, [&](IntRequest& r, int) {
        ++calls;
        r.answer = 2 * r.question;
        r.reply();
    });
    Twice service([&](IntRequest& r) { dispatcher.push(r); });
    std::vector<IntRequest> requests = numbered(2000);
    const Result result = run_closed_loop(service, std::span(requests), 4);
    CHECK(calls == 2000);
    CHECK(result.answered == 2000);
    CHECK(result.throughput > 0);
    CHECK(std::ranges::all_of(requests, [](const auto& r) { return r.answer == 2 * r.question; }));
}

namespace {

// A system for the test of BenchOf: the service doubles numbers, keeps the
// multiples of `keep`, and has a wrong answer for the number `wrong`.
struct Doubles {
    using Service = w40::Service<int, int>;
    int keep = 0, wrong = -1;

    struct Double final : Service {
        const Doubles& system;
        std::vector<Request*> kept;
        explicit Double(const Doubles& s) : system(s) {}
        ~Double() override {
            for (Request* r : kept) r->reject();
        }
        void submit(Request& r) override {
            r.answer = 2 * r.question + (r.question == system.wrong);
            if (system.keep > 0 && r.question % system.keep == 0) kept.push_back(&r);
            else r.reply();
        }
    };
    std::unique_ptr<Service> start(const Options&) { return std::make_unique<Double>(*this); }
    void ask(std::span<Service::Request> requests, std::span<const std::uint64_t>, std::uint64_t seed) {
        for (std::size_t i = 0; i < requests.size(); ++i) requests[i].question = static_cast<int>(i + seed);
    }
    std::string check(std::span<const Service::Request> requests) const {
        for (const auto& r : requests) {
            if (!r.done()) return "a request still belongs to the service";
            if (r.status() == Status::answered && r.answer != 2 * r.question) return std::format("2 * {} is not {}", r.question, r.answer);
        }
        return {};
    }
};

}  // namespace

TEST_CASE("harness: one run of a system: ask, send, check") {
    const Load load{.rate = 2000, .seconds = 0.1, .warmup = 0, .patience = 0.02, .seed = 1000};
    SUBCASE("good") {
        BenchOf<Doubles> bench;
        for (int run = 0; run < 2; ++run) {
            bench.ask(load);
            const Result r = bench.send();
            CHECK(r.requests > 100);
            CHECK(r.answered == r.requests);
            CHECK_NOTHROW(bench.check());
            bench.ask(load);  // new requests: a service answers each one only one time
            CHECK(bench.send_closed(2).answered == r.requests);
            CHECK_NOTHROW(bench.check());
        }
    }
    SUBCASE("wrong") {
        BenchOf<Doubles> bench(Doubles{.keep = 0, .wrong = 1050});
        bench.ask(load);
        bench.send();
        CHECK_THROWS_WITH_AS(bench.check(), "2 * 1050 is not 2101", std::runtime_error);
    }
    SUBCASE("too slow") {  // nobody may read or free a request that the service can still change
        BenchOf<Doubles> bench(Doubles{.keep = 10, .wrong = -1});
        for (int run = 0; run < 3; ++run) {
            bench.ask(load);
            const Result r = bench.send();
            CHECK(r.pending > 10);
            CHECK(r.lost >= r.pending);
            if (run != 0) CHECK_NOTHROW(bench.check());  // after run 0, the next ask ends the service
        }
    }
}

namespace {

// One of the two dispatchers, with the same interface.
struct AnyDispatcher {
    std::optional<Dispatcher<IntRequest>> simple;
    std::optional<BatchDispatcher<IntRequest>> batched;
    AnyDispatcher(bool batches, int threads, std::function<void(IntRequest&, int)> handle) {
        if (batches)
            batched.emplace(threads, [handle](std::span<IntRequest* const> batch, int w) {
                for (IntRequest* r : batch) handle(*r, w);
            });
        else
            simple.emplace(threads, handle);
    }
    void push(IntRequest& r) { batched ? batched->push(r) : simple->push(r); }
};

}  // namespace

TEST_CASE("harness: both dispatchers answer each request exactly one time") {
    const std::size_t n = optimized ? 200'000 : 20'000;
    for (const bool batches : {false, true}) {
        for (const int threads : {1, 2, 7}) {
            CAPTURE(batches);
            CAPTURE(threads);
            std::vector<std::atomic<int>> calls(n);
            std::atomic<int> strange{0};
            std::vector<IntRequest> requests = numbered(n);
            AnyDispatcher dispatcher(batches, threads, [&](IntRequest& r, int worker) {
                strange += worker < 0 || worker >= threads;
                calls[static_cast<std::size_t>(r.question)].fetch_add(1, std::memory_order_relaxed);
                r.answer = 2 * r.question;
                r.reply();
            });
            Twice service([&](IntRequest& r) { dispatcher.push(r); });
            send_all(service, std::span(requests));
            CHECK(strange == 0);
            CHECK(std::ranges::all_of(calls, [](const auto& c) { return c == 1; }));
            CHECK(std::ranges::all_of(requests, [](const auto& r) { return r.status() == Status::answered && r.answer == 2 * r.question; }));
        }
    }
}

TEST_CASE("harness: a dispatcher that ends rejects what is left") {
    for (const bool batches : {false, true}) {
        CAPTURE(batches);
        std::atomic<bool> go{false};
        std::vector<IntRequest> requests(300);
        std::optional<AnyDispatcher> dispatcher;
        dispatcher.emplace(batches, 2, [&](IntRequest& r, int) {
            while (!go) std::this_thread::yield();
            r.reply();
        });
        for (auto& r : requests) dispatcher->push(r);
        const std::jthread later([&] {
            std::this_thread::sleep_for(std::chrono::milliseconds(20));
            go = true;
        });
        dispatcher.reset();
        CHECK(std::ranges::all_of(requests, &IntRequest::done));
    }
}

TEST_CASE("harness: a queue with a limit rejects at once, and takes requests again later") {
    std::atomic<bool> go{false};
    BatchDispatcher<IntRequest> dispatcher(
        1,
        [&](std::span<IntRequest* const> batch, int) {
            while (!go) std::this_thread::yield();
            for (IntRequest* r : batch) r->reply();
        },
        10);
    std::vector<IntRequest> first(200), second(5);
    for (auto& r : first) dispatcher.push(r);
    CHECK(count(std::span<const IntRequest>(first), Status::rejected) >= 200 - 10 - BatchDispatcher<IntRequest>::max_batch);
    go = true;
    wait_for_all(std::span(first));
    for (auto& r : second) {
        dispatcher.push(r);
        wait_for_all(std::span(&r, 1));
        CHECK(r.status() == Status::answered);
    }
}

TEST_CASE("harness: the usage meter sees who works and who sleeps") {
    std::atomic<bool> stop{false};
    std::atomic<int> ready{0};
    const std::jthread busy([&] {
        name_thread("busy one");
        ++ready;
        while (!stop) (void)now_ns();
    });
    const std::jthread lazy([&] {
        name_thread("lazy one");
        ++ready;
        while (!stop) std::this_thread::sleep_for(std::chrono::milliseconds(1));
    });
    while (ready < 2) std::this_thread::yield();
    const UsageMeter meter;
    std::this_thread::sleep_for(std::chrono::milliseconds(200));
    const auto threads = meter.threads();
    stop = true;
    REQUIRE(std::ranges::count(threads, "busy one", &ThreadUsage::name) == 1);
    REQUIRE(std::ranges::count(threads, "lazy one", &ThreadUsage::name) == 1);
    const ThreadUsage worker = *std::ranges::find(threads, "busy one", &ThreadUsage::name);
    const ThreadUsage sleeper = *std::ranges::find(threads, "lazy one", &ThreadUsage::name);
    CHECK(worker.on_core + worker.ready > 0.5);
    CHECK(sleeper.on_core < worker.on_core + worker.ready);
    CHECK(sleeper.sleeps > worker.sleeps);
    CHECK(usage_table(threads).contains("lazy one"));
}

#ifndef W40_TSAN  // ThreadSanitizer delays signals, so a profile under it means nothing
namespace {

std::atomic<bool> stop_burning{false};

[[gnu::noinline]] void burn_the_core() {
    double x = 1;
    while (!stop_burning.load(std::memory_order_relaxed)) x = std::sqrt(x + 1);
    tira::keep(x);
}
[[gnu::noinline]] void wait_for_the_end(std::mutex& m) {
    const std::lock_guard lock(m);
    tira::keep(m);
}

}  // namespace

TEST_CASE("harness: the profiler sees the work, and in wall mode also the waiting") {
    for (const Clock clock : {Clock::cpu, Clock::wall}) {
        CAPTURE(clock == Clock::wall);
        std::mutex mutex;
        std::unique_lock held(mutex);
        stop_burning = false;
        std::atomic<int> ready{0};
        const std::jthread worker([&] {
            name_thread("burner");
            ++ready;
            burn_the_core();
        });
        const std::jthread waiter([&] {
            name_thread("waiter");
            ++ready;
            wait_for_the_end(mutex);
        });
        while (ready < 2) std::this_thread::yield();
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        Profiler profiler(clock, 500);
        std::this_thread::sleep_for(std::chrono::milliseconds(300));
        const auto stacks = profiler.stop();
        stop_burning = true;
        held.unlock();
        std::size_t burning = 0, waiting = 0;
        for (const auto& [stack, samples] : stacks) {
            if (stack.starts_with("burner") && stack.contains("burn_the_core")) burning += samples;
            if (stack.starts_with("waiter") && stack.contains("wait_for_the_end")) waiting += samples;
        }
        CHECK(burning > 0);
        CHECK((waiting > 0) == (clock == Clock::wall));
        CHECK(profile_table(stacks).contains("burn_the_core"));
    }
}
#endif
