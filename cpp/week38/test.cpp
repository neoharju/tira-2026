// Tests for week 38. Run the tests of one task with: ./w38_test -tc="task3*"
//
// There are three kinds of tests, and each one finds what the others miss:
//
//   one thread     the structure against a simple one from the standard library
//   every order    small random programs in the model checker (programs.hpp)
//   real threads   many operations on this machine. Run them in the presets debug
//                  (memory errors) and tsan (data races) too.
//
// A test never fails because the machine is slow. Only a test that hangs is
// stopped after some minutes.
#include <doctest/doctest.h>
#include <sys/resource.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <deque>
#include <map>
#include <memory>
#include <numeric>
#include <optional>
#include <random>
#include <set>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

#include "baseline.hpp"
#include "cores.hpp"
#include "hazard.hpp"
#include "model.hpp"
#include "mutants.hpp"
#include "programs.hpp"
#include "tasks.hpp"

using namespace w38;

namespace {

// The builds with sanitizers are slow, so they get smaller tests.
#ifdef __OPTIMIZE__
constexpr std::size_t much = 10;
#else
constexpr std::size_t much = 1;
#endif
#if defined(__SANITIZE_ADDRESS__) || defined(__SANITIZE_THREAD__)
constexpr bool sanitized = true;
#elif defined(__has_feature)
#if __has_feature(address_sanitizer) || __has_feature(thread_sanitizer)
constexpr bool sanitized = true;
#else
constexpr bool sanitized = false;
#endif
#else
constexpr bool sanitized = false;
#endif

// Runs f(0), ..., f(threads - 1) at the same time.
template <class F>
void at_the_same_time(unsigned threads, F f) {
    std::vector<std::jthread> team;
    for (unsigned i = 0; i < threads; ++i) team.emplace_back([&f, i] { f(i); });
}

// Runs `count` random programs in the model checker.
constexpr model::Options some_executions{.executions = 200 * much, .random = 150 * much};
constexpr model::Options nobody_waits{.executions = 200 * much, .random = 150 * much, .nobody_waits = true};
template <class Make>
void check_programs(Make make, std::uint64_t count, const model::Options& options = some_executions) {
    for (std::uint64_t seed = 1; seed <= count; ++seed) {
        const programs::Program p = make(seed);
        const model::Result r = model::check(p.scenario, options);
        INFO("the program: " << p.text << "\n" << r.trace);
        REQUIRE_MESSAGE(r.ok, r.what);
    }
}

// ---------------------------------------------------------------- Litmus tests

struct Litmus {
    Litmus() { Model::name(x, "x"), Model::name(y, "y"); }
    Model::atomic<int> x{0}, y{0};
    std::array<int, 4> r{};  // what the threads read
};
// Every result that the checker finds for these threads, for example "00 01 10".
template <class... F>
std::string results(int count, F... threads) {
    std::set<std::string> seen;
    const auto scenario = [&](model::Run& run) {
        auto& s = run.share<Litmus>();
        std::size_t t = 0;
        (run.thread(programs::thread_names[t++], [&s, threads] { threads(s); }), ...);
        run.finally([&] {
            std::string text;
            for (int i = 0; i < count; ++i) text += std::to_string(s.r[static_cast<std::size_t>(i)]);
            seen.insert(text);
        });
    };
    const model::Result r = model::check(scenario, {.executions = 0, .random = 10});
    CHECK_MESSAGE(r.ok, r.trace);
    CHECK(r.complete);
    std::string all;
    for (const std::string& s : seen) all += (all.empty() ? "" : " ") + s;
    return all;
}

constexpr auto relaxed = std::memory_order_relaxed;
constexpr auto acquire = std::memory_order_acquire;
constexpr auto release = std::memory_order_release;
constexpr auto seq_cst = std::memory_order_seq_cst;

}  // namespace

TEST_CASE("given: the model checker, two threads that write first and then read") {
    const auto store_buffer = [](std::memory_order store, std::memory_order load) {
        return results(2, [=](Litmus& s) { s.x.store(1, store), s.r[0] = s.y.load(load); }, [=](Litmus& s) { s.y.store(1, store), s.r[1] = s.x.load(load); });
    };
    CHECK(store_buffer(relaxed, relaxed) == "00 01 10 11");
    CHECK(store_buffer(release, acquire) == "00 01 10 11");
    CHECK(store_buffer(seq_cst, acquire) == "00 01 10 11");
    CHECK(store_buffer(seq_cst, seq_cst) == "01 10 11");

    const auto with_fence = [](Litmus& s) { s.x.store(1, relaxed), Model::fence(seq_cst), s.r[0] = s.y.load(relaxed); };
    CHECK(results(2, with_fence, [](Litmus& s) { s.y.store(1, relaxed), Model::fence(seq_cst), s.r[1] = s.x.load(relaxed); }) == "01 10 11");
    CHECK(results(2, with_fence, [](Litmus& s) { s.y.store(1, relaxed), s.r[1] = s.x.load(relaxed); }) == "00 01 10 11");
}

TEST_CASE("given: the model checker, a message and its flag") {
    const auto message = [](std::memory_order store, std::memory_order load) {
        return results(2, [=](Litmus& s) { s.x.store(1, relaxed), s.y.store(1, store); }, [=](Litmus& s) { s.r[0] = s.y.load(load), s.r[1] = s.x.load(relaxed); });
    };
    CHECK(message(relaxed, relaxed) == "00 01 10 11");  // 10: the flag is there, and the message is not
    CHECK(message(release, relaxed) == "00 01 10 11");
    CHECK(message(relaxed, acquire) == "00 01 10 11");
    CHECK(message(release, acquire) == "00 01 11");
    CHECK(results(2, [](Litmus& s) { s.x.store(1, relaxed), Model::fence(release), s.y.store(1, relaxed); },
                  [](Litmus& s) { s.r[0] = s.y.load(relaxed), Model::fence(acquire), s.r[1] = s.x.load(relaxed); }) == "00 01 11");
}

TEST_CASE("given: the model checker, more litmus tests") {
    // One variable never goes back in time, not even with relaxed.
    CHECK(results(2, [](Litmus& s) { s.x.store(1, relaxed), s.x.store(2, relaxed); }, [](Litmus& s) { s.r[0] = s.x.load(relaxed), s.r[1] = s.x.load(relaxed); }) ==
          "00 01 02 11 12 22");
    // Two readers can disagree about the order of two writers, but not with seq_cst.
    const auto two_readers = [](std::memory_order store, std::memory_order load) {
        return results(4, [=](Litmus& s) { s.x.store(1, store); }, [=](Litmus& s) { s.y.store(1, store); },
                       [=](Litmus& s) { s.r[0] = s.x.load(load), s.r[1] = s.y.load(load); }, [=](Litmus& s) { s.r[2] = s.y.load(load), s.r[3] = s.x.load(load); });
    };
    CHECK(two_readers(release, acquire).contains("1010"));
    CHECK_FALSE(two_readers(seq_cst, seq_cst).contains("1010"));
    // What B knows, C knows too, if B tells it with release and acquire. Without: 110.
    CHECK_FALSE(results(3, [](Litmus& s) { s.x.store(1, relaxed); }, [](Litmus& s) { s.r[0] = s.x.load(relaxed), s.y.store(1, release); },
                        [](Litmus& s) { s.r[1] = s.y.load(acquire), s.r[2] = s.x.load(relaxed); })
                    .contains("110"));
    // Two updates never lose one of them, and a load with a store can.
    CHECK(results(2, [](Litmus& s) { s.r[0] = s.x.fetch_add(1, relaxed); }, [](Litmus& s) { s.r[1] = s.x.fetch_add(1, relaxed); }) == "01 10");
    CHECK(results(2, [](Litmus& s) { s.r[0] = s.x.load(), s.x.store(s.r[0] + 1); }, [](Litmus& s) { s.r[1] = s.x.load(), s.x.store(s.r[1] + 1); }) == "00 01 10");
    // C++ allows 11 here, and this checker does not show it (see model.hpp).
    CHECK(results(2, [](Litmus& s) { s.r[0] = s.y.load(relaxed), s.x.store(1, relaxed); }, [](Litmus& s) { s.r[1] = s.x.load(relaxed), s.y.store(1, relaxed); }) == "00 01 10");
}

TEST_CASE("given: the model checker says what is wrong") {
    struct Shared {
        Model::atomic<int> flag{0};
        Model::atomic<int*> pointer{nullptr};
        Model::var<int> value;
    };
    const auto what = [](auto a, auto b) {
        const model::Result r = model::check([=](model::Run& run) {
            auto& s = run.share<Shared>();
            run.thread("A", [&s, a] { a(s); });
            run.thread("B", [&s, b] { b(s); });
        });
        CHECK(r.ok == r.trace.empty());
        CHECK(r.ok == (r.found == 0));
        return r.what;
    };
    const auto nothing = [](Shared&) {};
    CHECK(what([](Shared& s) { s.value.write(1), s.flag.store(1, release); }, [](Shared& s) { if (s.flag.load(acquire) == 1) (void)s.value.read(); }) == "");
    CHECK(what([](Shared& s) { s.value.write(1), s.flag.store(1, relaxed); }, [](Shared& s) { if (s.flag.load(acquire) == 1) (void)s.value.read(); }).starts_with("a data race: "));
    CHECK(what([](Shared& s) { s.value.write(1); }, [](Shared& s) { s.value.write(2); }).starts_with("a data race: "));
    CHECK(what([](Shared& s) { model::require(s.flag.load() == 0, "B was faster"); }, [](Shared& s) { s.flag.store(1); }) == "B was faster");
    CHECK(what([](Shared&) { throw std::runtime_error("no room"); }, nothing) == "an exception leaves A: no room");

    // Threads that wait forever, with wait() and in a loop, and a loop that forgets pause().
    CHECK(what([](Shared& s) { s.flag.wait(0); }, nothing).starts_with("nobody can go on: A sleeps in "));
    CHECK(what([](Shared& s) { while (s.flag.load() == 0) Model::pause(); }, nothing).starts_with("nobody can go on: A waits in "));
    CHECK(what([](Shared& s) { while (s.flag.load() == 0) Model::pause(); }, [](Shared& s) { s.flag.store(1); }) == "");
    CHECK(what([](Shared& s) { while (s.flag.load() == 0) {} }, nothing).ends_with("is there a loop that waits without Env::pause()?"));

    // Memory.
    struct Node {
        Model::atomic<int> number{1};
    };
    CHECK(what([](Shared&) { Model::make<Node>(); }, nothing) == "a leak: 1 of the 1 objects from Env::make are never freed");
    CHECK(what([](Shared&) { Node* n = Model::make<Node>(); Model::destroy(n), Model::destroy(n); }, nothing) == "object 1 is freed two times");
    CHECK(what([](Shared&) { Node* n = Model::make<Node>(); Model::destroy(n), (void)n->number.load(); }, nothing).contains("after it was freed"));
    CHECK(what([](Shared& s) { alignas(8) std::array<std::byte, 64> bytes{}; (void)reinterpret_cast<Model::atomic<int>*>(bytes.data())->load(), s.flag.store(1); }, nothing)
              .contains("memory that is not a variable"));
    if (!sanitized) {  // with a sanitizer, the program stops here
        CHECK(what([](Shared& s) { *s.pointer.load() = 1; }, nothing).contains("does it follow a null pointer?"));
    }
}

TEST_CASE("given: the model checker says who waits for another thread") {
    struct Shared {
        SpinLock<Model> lock;
        Model::atomic<int> count{0};
    };
    // The execution in which a thread with a lock loses its core at the worst moment.
    const auto with_a_lock = [](model::Run& run) {
        auto& s = run.share<Shared>();
        for (const char* name : {"A", "B"}) {
            run.thread(name, [&s] {
                s.lock.lock();
                s.count.store(s.count.load(relaxed) + 1, relaxed);
                s.lock.unlock();
            });
        }
    };
    CHECK(model::check(with_a_lock).ok);
    const model::Result r = model::check(with_a_lock, {.nobody_waits = true});
    CHECK(!r.ok);
    CHECK(r.what.contains(" waits for another thread in structures.hpp:"));
    // A thread that only tries again needs nobody.
    const auto without_a_lock = [](model::Run& run) {
        auto& s = run.share<Shared>();
        for (const char* name : {"A", "B"}) {
            run.thread(name, [&s] {
                int old = s.count.load(relaxed);
                while (!s.count.compare_exchange_weak(old, old + 1, relaxed)) Model::pause();
            });
        }
        run.finally([&s] { model::require(s.count.load() == 2, "an increment is lost"); });
    };
    const model::Result good = model::check(without_a_lock, {.nobody_waits = true});
    CHECK_MESSAGE(good.ok, good.trace);
    CHECK(good.complete);
}

TEST_CASE("given: the model checker weakens each order") {
    const auto needs = model::weaken_each([](model::Run& run) {
        struct Shared {
            Model::var<int> value;
            Model::atomic<bool> ready{false};
        };
        auto& s = run.share<Shared>();
        run.thread("A", [&s] { s.value.write(1), s.ready.store(true, release); });
        run.thread("B", [&s] { if (s.ready.load(acquire)) (void)s.value.read(); });
    });
    REQUIRE(needs.size() == 2);
    for (const model::Need& n : needs) CHECK(!n.result.ok);
}

TEST_CASE("given: a lock, a stack and a table") {
    const auto lock = [](model::Run& run) {
        struct Shared {
            SpinLock<Model> lock;
            Model::var<int> count{0};
        };
        auto& s = run.share<Shared>();
        for (const char* name : {"A", "B"}) {
            run.thread(name, [&s] {
                for (int i = 0; i < 2; ++i) s.lock.lock(), s.count.write(s.count.read() + 1), s.lock.unlock();
            });
        }
        run.finally([&s] { model::require(s.count.read() == 4, "an update is lost"); });
    };
    const model::Result r = model::check(lock, {.executions = 2'000 * much});
    CHECK_MESSAGE(r.ok, r.trace);

    std::mt19937_64 random(1);
    DeleteNow<Real> now(1);
    Stack<Real, int, DeleteNow<Real>> stack(now);
    std::vector<int> expected;
    Table<Real, DeleteNow<Real>> table(now, 16);
    std::map<Key, Value> map;
    for (int i = 0; i < 20'000; ++i) {
        if (random() % 2 == 0) {
            stack.push(i);
            expected.push_back(i);
        } else {
            const auto last = expected.empty() ? std::nullopt : std::optional(expected.back());
            REQUIRE(stack.top(0) == last);
            REQUIRE(stack.pop(0) == last);
            if (last) expected.pop_back();
        }

        const Key k = random() % 100;
        const auto it = map.find(k);
        REQUIRE(table.find(0, k) == (it == map.end() ? std::nullopt : std::optional(it->second)));
        if (i % 2 == 0) {
            REQUIRE(table.put(0, k, static_cast<Value>(i)) == (it == map.end()));
            map[k] = static_cast<Value>(i);
        } else {
            REQUIRE(table.erase(0, k) == (map.erase(k) == 1));
        }
    }
}

TEST_CASE("given: histories and the baselines") {
    const QueueSpec queue{.capacity = 3};
    for (std::uint64_t seed = 1; seed <= 200; ++seed) {
        CHECK(baseline::search(queue, random_history(queue, 3, 20, 50, seed)));
        CHECK(baseline::search(RegisterSpec{}, random_history(RegisterSpec{}, 3, 20, 50, seed)));
    }

    std::mt19937_64 random(2);
    baseline::CoupledTree tree;
    std::map<Key, Value> map;
    for (Value i = 0; i < 20'000; ++i) {
        const Key k = random() % 10'000;
        REQUIRE(tree.insert(k, i) == !map.contains(k));
        map[k] = i;
        const Key lo = random() % 10'000;
        const auto it = map.find(lo);
        REQUIRE(tree.find(lo) == (it == map.end() ? std::nullopt : std::optional(it->second)));
        if (i % 100 != 0) continue;
        std::vector<std::pair<Key, Value>> out;
        tree.scan(lo, lo + 500, out);
        REQUIRE(std::ranges::equal(out, std::vector<std::pair<Key, Value>>(map.lower_bound(lo), map.upper_bound(lo + 500))));
    }
}

// ---------------------------------------------------------------- Tasks 1 and 2: queues

namespace {

// One thread, against std::deque. With one thread, "full" and "empty" are exact.
template <class Q>
void queue_with_one_thread(std::size_t capacity) {
    CAPTURE(capacity);
    Q q(capacity);
    std::deque<std::string> expected;
    std::mt19937_64 random(capacity);
    for (int i = 0; i < 20'000; ++i) {
        if (random() % 1000 < (i / 1000 % 2 == 0 ? 600u : 400u)) {  // sometimes it becomes full, and sometimes empty
            const std::string value = "the value " + std::to_string(i);
            REQUIRE(q.try_push(value) == (expected.size() < capacity));
            if (expected.size() < capacity) expected.push_back(value);
        } else {
            const auto value = q.try_pop();
            REQUIRE(value.has_value() == !expected.empty());
            if (!value) continue;
            REQUIRE(*value == expected.front());
            expected.pop_front();
        }
    }
}

// `producers` threads put `count` values each into the queue, and `consumers` threads
// take them out.
template <class Q>
void queue_with_threads(std::size_t capacity, unsigned producers, unsigned consumers, std::uint64_t count) {
    CAPTURE(capacity);
    CAPTURE(producers);
    CAPTURE(consumers);
    const Watchdog dog("this test hangs: producers and consumers. Is a full queue never empty again?");
    Q q(capacity);
    std::atomic<unsigned> producing{producers};
    std::vector<std::vector<std::uint64_t>> got(consumers);
    at_the_same_time(producers + consumers, [&](unsigned me) {
        int rounds = 0;
        if (me < producers) {
            for (std::uint64_t i = 0; i < count; ++i)
                while (!q.try_push(me * count + i)) wait_a_little(rounds);
            producing.fetch_sub(1, std::memory_order_release);
            return;
        }
        auto& mine = got[me - producers];
        while (mine.size() <= producers * count) {  // with more values than this, one came out two times
            const bool last_look = producing.load(std::memory_order_acquire) == 0;
            if (const auto v = q.try_pop()) mine.push_back(*v);
            else if (last_look) return;  // nobody puts anything in any more, and the queue is empty
            else wait_a_little(rounds);
        }
    });
    CHECK(!q.try_pop());
    std::vector<int> times(producers * count, 0);
    bool in_order = true;
    for (const auto& mine : got) {
        std::vector<std::uint64_t> last(producers, 0);  // of each producer: 1 + the last number that this consumer saw
        for (const std::uint64_t v : mine) {
            REQUIRE(v < times.size());
            ++times[v];
            in_order = in_order && v % count + 1 > last[v / count];
            last[v / count] = v % count + 1;
        }
    }
    CHECK_MESSAGE(std::ranges::count(times, 0) == 0, "values are lost");
    CHECK_MESSAGE(std::ranges::max(times) == 1, "a value came out two times");
    CHECK_MESSAGE(in_order, "the values of one producer came out in a wrong order");
}

}  // namespace

TEST_CASE("task1 one thread") {
    for (std::size_t capacity : {1, 2, 4, 64}) queue_with_one_thread<SpscRing<Real, std::string>>(capacity);
}
TEST_CASE("task1 every order of small programs") { check_programs(programs::random_ring_program<SpscRing<Model, int>>, 40, nobody_waits); }
TEST_CASE("task1 a producer and a consumer") {
    for (std::size_t capacity : {1, 2, 64, 1024}) queue_with_threads<SpscRing<Real, std::uint64_t>>(capacity, 1, 1, 20'000 * much);
}

TEST_CASE("task2 one thread") {
    for (std::size_t capacity : {2, 4, 64}) queue_with_one_thread<MpmcQueue<Real, std::string>>(capacity);
}
TEST_CASE("task2 every order of small programs") { check_programs(programs::random_queue_program<MpmcQueue<Model, int>>, 60); }
TEST_CASE("task2 no thread waits for another one") { check_programs(programs::random_queue_program<MpmcQueue<Model, int>>, 10, nobody_waits); }
TEST_CASE("task2 producers and consumers") {
    for (std::size_t capacity : {2, 64}) {
        queue_with_threads<MpmcQueue<Real, std::uint64_t>>(capacity, 1, 1, 10'000 * much);
        queue_with_threads<MpmcQueue<Real, std::uint64_t>>(capacity, 2, 2, 10'000 * much);
        queue_with_threads<MpmcQueue<Real, std::uint64_t>>(capacity, 3, 1, 5'000 * much);
        queue_with_threads<MpmcQueue<Real, std::uint64_t>>(capacity, 1, 3, 10'000 * much);
    }
}

// ---------------------------------------------------------------- Task 3: a deque

TEST_CASE("task3 one thread") {
    for (std::size_t capacity : {1, 2, 256}) {
        CAPTURE(capacity);
        WorkDeque<Real, int> d(capacity);
        std::deque<int> expected;
        std::mt19937_64 random(capacity);
        for (int i = 0; i < 40'000; ++i) {
            const auto what = random() % 1000;
            if (what < (i / 4000 % 2 == 0 ? 600u : 300u)) {  // sometimes it grows, and sometimes it becomes empty
                d.push(i);
                expected.push_back(i);
            } else {
                const bool mine = what % 2 == 0;
                const auto value = mine ? d.pop() : d.steal();
                REQUIRE(value.has_value() == !expected.empty());
                if (!value) continue;
                REQUIRE(*value == (mine ? expected.back() : expected.front()));
                if (mine) expected.pop_back();
                else expected.pop_front();
            }
            REQUIRE(d.empty() == expected.empty());
        }
    }
}
TEST_CASE("task3 every order of small programs") { check_programs(programs::random_deque_program<WorkDeque<Model, int>>, 80); }
TEST_CASE("task3 no thread waits for another one") { check_programs(programs::random_deque_program<WorkDeque<Model, int>>, 10, nobody_waits); }
TEST_CASE("task3 an owner and thieves") {
    for (unsigned thieves : {1u, 3u}) {
        CAPTURE(thieves);
        const int count = static_cast<int>(40'000 * much);
        WorkDeque<Real, int> d(2);
        std::vector<std::vector<int>> got(thieves + 1);
        std::atomic<bool> done{false};
        at_the_same_time(thieves + 1, [&](unsigned me) {
            if (me > 0) {
                int rounds = 0;
                while (!done.load(std::memory_order_acquire)) {
                    if (const auto v = d.steal()) got[me].push_back(*v);
                    else wait_a_little(rounds);
                }
                return;
            }
            std::mt19937_64 random(thieves);
            for (int i = 0; i < count;) {  // the owner puts a few in and takes a few out, so the deque is often almost empty
                for (auto n = random() % 4; n > 0 && i < count; --n) d.push(i++);
                for (auto n = random() % 4; n > 0; --n)
                    if (const auto v = d.pop()) got[0].push_back(*v);
            }
            while (got[0].size() <= static_cast<std::size_t>(count)) {  // with more values than this, one came out two times
                const auto v = d.pop();
                if (!v) break;
                got[0].push_back(*v);
            }
            done.store(true, std::memory_order_release);
        });
        std::vector<int> times(static_cast<std::size_t>(count), 0);
        for (const auto& mine : got)
            for (const int v : mine) ++times.at(static_cast<std::size_t>(v));
        CHECK_MESSAGE(std::ranges::count(times, 0) == 0, "values are lost");
        CHECK_MESSAGE(std::ranges::max(times) == 1, "a value came out two times");
    }
}

// ---------------------------------------------------------------- Task 4: a scheduler

namespace {

template <class S>
long fib(S& s, int n) {
    if (n < 2) return n;
    long a = 0;
    Group g(s);
    g.spawn([&] { a = fib(s, n - 1); });
    const long b = fib(s, n - 2);
    g.wait();
    return a + b;
}
double cpu_seconds() {
    rusage r{};
    getrusage(RUSAGE_SELF, &r);
    return static_cast<double>(r.ru_utime.tv_sec + r.ru_stime.tv_sec) + 1e-6 * static_cast<double>(r.ru_utime.tv_usec + r.ru_stime.tv_usec);
}

template <class S>
void scheduler_does_all_tasks() {
    const Watchdog dog("this test hangs: a scheduler with many small tasks");
    for (unsigned threads : {1u, 2u, 4u, 7u}) {
        CAPTURE(threads);
        S s(threads);
        long f = 0;
        s.run([&] { f = fib(s, 16); });
        CHECK(f == 987);
        for (std::uint64_t seed = 1; seed <= 3; ++seed) {
            const RandomTree tree{.seed = seed, .top = 50 * static_cast<int>(much), .work = 1};
            std::uint64_t nodes = 0;
            s.run([&] { nodes = count_nodes(s, tree, tree.root()); });
            CHECK(nodes == count_nodes(tree, tree.root()));
        }
        // A group that nobody waits for: its destructor does it.
        std::atomic<int> count{0};
        s.run([&] {
            Group g(s);
            for (int i = 0; i < 1000; ++i) g.spawn([&count] { count.fetch_add(1, std::memory_order_relaxed); });
        });
        CHECK(count.load() == 1000);
    }
}

// Two tasks that wait for each other: they need two threads at the same time. So the
// other thread must wake up in each round, whatever it was doing before.
template <class S>
void scheduler_wakes_a_thread() {
    const Watchdog dog("this test hangs: two tasks that need two threads. Does a thread sleep although there is a task?");
    S s(2);
    for (std::size_t round = 0; round < 2'000 * much; ++round) {
        if (round % 100 == 0) std::this_thread::sleep_for(std::chrono::milliseconds(1));  // now the other thread sleeps for sure
        s.run([&] {
            std::atomic<int> here{0};
            Group g(s);
            for (int i = 0; i < 2; ++i) {
                g.spawn([&here] {
                    here.fetch_add(1, std::memory_order_acq_rel);
                    for (int rounds = 0; here.load(std::memory_order_acquire) < 2;) wait_a_little(rounds);
                });
            }
        });
    }
}

}  // namespace

TEST_CASE("given: the scheduler with one queue") {
    scheduler_does_all_tasks<baseline::CentralScheduler>();
    scheduler_wakes_a_thread<baseline::CentralScheduler>();
}
TEST_CASE("task4 all tasks run") { scheduler_does_all_tasks<Scheduler>(); }
TEST_CASE("task4 no thread sleeps while there is work") { scheduler_wakes_a_thread<Scheduler>(); }
TEST_CASE("task4 a thread without work sleeps") {
    Scheduler s(4);
    long f = 0;
    s.run([&] { f = fib(s, 10); });
    CHECK(f == 55);
    std::this_thread::sleep_for(std::chrono::milliseconds(50));  // time to fall asleep
    const double before = cpu_seconds();
    std::this_thread::sleep_for(std::chrono::milliseconds(300));
    CHECK_MESSAGE(cpu_seconds() - before < 0.1, "the idle threads use the CPU: three of them that only wait would need up to 0.9 s here");
}

// ---------------------------------------------------------------- Task 5: epochs

namespace {

struct Counted {
    static inline std::atomic<int> alive{0};
    Counted() { alive.fetch_add(1, std::memory_order_relaxed); }
    ~Counted() { alive.fetch_sub(1, std::memory_order_relaxed); }
    Counted(const Counted&) = delete;
    Counted& operator=(const Counted&) = delete;
};

// Readers and writers on one table. The debug build notices each use of freed memory.
template <class Reclaim, class Read>
void reclaimer_with_threads(Read read) {
    Reclaim reclaim(4);
    Table<Real, Reclaim> table(reclaim, 8);
    Stack<Real, std::uint64_t, Reclaim> stack(reclaim);
    for (Key k = 0; k < 64; ++k) table.put(0, k, k << 32);
    stack.push(0);
    std::atomic<int> wrong{0};
    at_the_same_time(4, [&](unsigned me) {
        std::mt19937_64 random(me);
        for (std::size_t i = 0; i < 10'000 * much; ++i) {
            const Key k = random() % 64;
            if (me < 2) {
                wrong.fetch_add(!read(table, stack, me, k), std::memory_order_relaxed);
            } else {
                stack.push(i % 2 == 0 ? 0 : 7);
                (void)stack.pop(me);
                table.put(me, k, (k << 32) + i);
            }
        }
    });
    CHECK(wrong.load() == 0);
}

}  // namespace

TEST_CASE("task5 the memory goes back") {
    {
        Epochs<Real> e(1, 16);
        int most = 0;
        for (int i = 0; i < 10'000; ++i) {
            e.retire(0, new Counted);
            most = std::max(most, Counted::alive.load());
        }
        CHECK_MESSAGE(most <= 100, "with a batch of 16, some 48 nodes should be enough, but " << most << " of 10,000 were not back");
        CHECK(e.waiting(0) == static_cast<std::size_t>(Counted::alive.load()));
    }
    CHECK_MESSAGE(Counted::alive.load() == 0, "the destructor gives the rest back");
}
TEST_CASE("task5 a reader holds back what it can see") {
    const Watchdog dog("this test hangs: does retire() wait for a reader?");
    Epochs<Real> e(2, 1);
    {
        const auto guard = e.enter(1);
        for (int i = 0; i < 100; ++i) e.retire(0, new Counted);
        CHECK_MESSAGE(Counted::alive.load() == 100, "a node went back while a reader that can hold it was inside");
    }
    for (int i = 0; i < 4; ++i) e.retire(0, new Counted);
    CHECK_MESSAGE(Counted::alive.load() <= 8, "the reader has left, but its nodes do not go back");
    {
        const auto guard = e.enter(0);  // the thread that removes nodes can be a reader too
        for (int i = 0; i < 100; ++i) e.retire(0, new Counted);
        CHECK(Counted::alive.load() >= 100);
    }
    for (int i = 0; i < 4; ++i) e.retire(0, new Counted);
    CHECK(Counted::alive.load() <= 8);
}
TEST_CASE("task5 readers that come and go do not stop it") {
    // In every moment, at least one of the two readers is inside. But none of them
    // stays for long, so the memory can go back.
    Epochs<Real> e(3, 1);
    std::array<std::unique_ptr<Epochs<Real>::Guard>, 2> guards;
    int most = 0;
    guards[0].reset(new auto(e.enter(0)));
    for (unsigned i = 0; i < 2'000; ++i) {
        guards[1 - i % 2].reset(new auto(e.enter(1 - i % 2)));  // the other one comes, and then this one goes
        guards[i % 2].reset();
        e.retire(2, new Counted);
        most = std::max(most, Counted::alive.load());
    }
    CHECK_MESSAGE(most <= 20, most << " of 2,000 nodes were not back: one reader at a time is enough to stop the memory");
}
TEST_CASE("task5 every order of small programs") {
    check_programs(programs::random_table_program<Epochs<Model>>, 40);
    check_programs([](std::uint64_t) { return programs::four_threads_program<Epochs<Model>>(); }, 1, {.executions = 4'000 * much, .random = 4'000 * much});
}
TEST_CASE("task5 readers and writers") {
    reclaimer_with_threads<Epochs<Real>>([](auto& table, auto& stack, unsigned me, Key k) {
        const auto top = stack.top(me);
        const auto v = table.find(me, k);
        return (!top || *top == 0 || *top == 7) && v && *v >> 32 == k;
    });
}

// ---------------------------------------------------------------- Task 6: a tree

namespace {

template <int Capacity>
void tree_with_one_thread() {
    CAPTURE(Capacity);
    OlcTree<Real, Capacity> tree;
    std::map<Key, Value> map;
    std::mt19937_64 random(Capacity);
    CHECK(!tree.find(7));
    std::vector<std::pair<Key, Value>> out;
    tree.scan(0, ~Key{0}, out);
    CHECK(out.empty());
    const Key keys = 1'000 * much;
    for (std::size_t i = 0; i < 3'000 * much; ++i) {
        const Key k = 2 * (random() % keys);  // so the odd keys are never there
        REQUIRE(tree.insert(k, i) == !map.contains(k));
        map[k] = i;
        const Key q = random() % (2 * keys);
        const auto it = map.find(q);
        REQUIRE(tree.find(q) == (it == map.end() ? std::nullopt : std::optional(it->second)));
        if (i % 20 != 0) continue;
        const Key hi = q + random() % 300;
        out.assign(1, {1, 1});  // what is in `out` stays
        tree.scan(q, hi, out);
        std::vector<std::pair<Key, Value>> expected(map.lower_bound(q), map.upper_bound(hi));
        expected.insert(expected.begin(), {1, 1});
        REQUIRE(std::ranges::equal(out, expected));
    }
    tree.insert(~Key{0}, 1), tree.insert(0, 2);  // the largest and the smallest key
    CHECK(tree.find(~Key{0}) == 1);
    CHECK(tree.find(0) == 2);
    out.clear();
    tree.scan(~Key{0} - 1, ~Key{0}, out);
    CHECK(out.size() == 1);
    out.clear();
    tree.scan(5, 4, out);
    CHECK(out.empty());
    tree.validate();
}

}  // namespace

TEST_CASE("task6 one thread") {
    tree_with_one_thread<3>();
    tree_with_one_thread<4>();
    tree_with_one_thread<64>();
}
TEST_CASE("task6 a reader writes to no node") {
    OlcTree<Real, 4> tree;
    for (Key k = 0; k < 1'000; ++k) tree.insert(k, k);
    const std::uint64_t locks = tree.locks();
    std::vector<std::pair<Key, Value>> out;
    for (Key k = 0; k < 1'000; ++k) (void)tree.find(k);
    tree.scan(0, 1'000, out);
    CHECK(out.size() == 1'000);
    CHECK_MESSAGE(tree.locks() == locks, "the readers have locked a node " << tree.locks() - locks << " times");
}
TEST_CASE("task6 every order of small programs") { check_programs(programs::random_tree_program<OlcTree<Model, 3>>, 40, {.executions = 60 * much, .random = 60 * much}); }
TEST_CASE("task6 readers and writers") {
    OlcTree<Real, 4> tree;  // small nodes: many splits
    const Key keys = 4'000 * much;
    for (Key k = 0; k < keys; k += 8) tree.insert(k, k);
    std::atomic<int> missing{0}, wrong{0};
    std::atomic<unsigned> writers{2};
    at_the_same_time(4, [&](unsigned me) {
        std::mt19937_64 random(me);
        if (me < 2) {
            for (Key k = me; k < keys; k += 2) {
                const Key mixed = me + 2 * (k / 2 * 7919 % (keys / 2));
                if (mixed % 8 != 0) tree.insert(mixed, mixed);
            }
            writers.fetch_sub(1, std::memory_order_acq_rel);
            return;
        }
        std::vector<std::pair<Key, Value>> out;
        while (writers.load(std::memory_order_acquire) > 0) {
            const Key k = random() % (keys / 8) * 8;
            const auto v = tree.find(k);
            missing.fetch_add(!v, std::memory_order_relaxed);
            const auto other = tree.find(k + 1 + random() % 7);
            wrong.fetch_add((v && *v != k) || (other && *other / 8 != k / 8), std::memory_order_relaxed);

            out.clear();
            const Key hi = std::min(k + 200, keys - 8);
            tree.scan(k, hi, out);
            Key next = k;  // the next key that must be there
            for (std::size_t i = 0; i < out.size(); ++i) {
                wrong.fetch_add(out[i].first != out[i].second || (i > 0 && out[i - 1].first >= out[i].first), std::memory_order_relaxed);
                if (out[i].first == next) next += 8;
            }
            missing.fetch_add(k <= hi && next <= hi / 8 * 8, std::memory_order_relaxed);
        }
    });
    CHECK_MESSAGE(missing.load() == 0, "a reader did not see a key that was there all the time");
    CHECK_MESSAGE(wrong.load() == 0, "a reader saw a wrong value, or a scan that is not in order");
    tree.validate();
    CHECK(tree.size() == keys);

    // Now each writer gives larger and larger values to two keys of its own, and each time it puts
    // a new key directly in front of one, so that they move. We know the order of the writes, as in
    // week 32: a find must return the value of the last insert that was done before, or a later one
    // that was called meanwhile.
    constexpr Key hot = 4, far = 1'000'000;
    struct alignas(cache_line) Written {
        std::atomic<Value> called{0}, done{0};
    };
    std::array<Written, hot> written;
    OlcTree<Real, 4> values;
    for (Key k = 0; k < hot; ++k) values.insert(far * (k + 1), 0);
    std::atomic<int> old{0};
    writers.store(2);
    at_the_same_time(4, [&](unsigned me) {
        std::mt19937_64 random(me);
        if (me < 2) {
            for (Value v = 1; v <= 2'000 * much; ++v) {
                const Key k = 2 * (random() % (hot / 2)) + me;
                written[k].called.store(v, std::memory_order_release);
                values.insert(far * (k + 1), v);
                written[k].done.store(v, std::memory_order_release);
                values.insert(far * k + v, 0);
            }
            writers.fetch_sub(1, std::memory_order_acq_rel);
            return;
        }
        std::array<Value, hot> seen{};
        while (writers.load(std::memory_order_acquire) > 0) {
            const Key k = random() % hot;
            const Value least = std::max(seen[k], written[k].done.load(std::memory_order_acquire));
            const std::optional<Value> v = values.find(far * (k + 1));
            const Value most = written[k].called.load(std::memory_order_acquire);
            old.fetch_add(!v || *v < least || *v > most, std::memory_order_relaxed);
            seen[k] = v.value_or(0);
        }
    });
    CHECK_MESSAGE(old.load() == 0, "a find returned a value that was not the present one at any moment of the call");
    values.validate();
}

// ---------------------------------------------------------------- Task 7: histories

namespace {

// Tries every order of all operations. Only for very small histories.
template <class Spec>
bool try_every_order(const Spec& spec, const History<typename Spec::Operation>& history) {
    std::vector<Event<typename Spec::Operation>> events;
    for (const auto& thread : history) events.insert(events.end(), thread.begin(), thread.end());
    std::vector<std::size_t> order(events.size());
    std::iota(order.begin(), order.end(), std::size_t{0});
    do {
        typename Spec::State state{};
        bool ok = true;
        for (std::size_t i = 0; i < order.size() && ok; ++i) {
            for (std::size_t j = i + 1; j < order.size(); ++j) ok = ok && events[order[j]].done > events[order[i]].call;
            ok = ok && spec.step(state, events[order[i]].what);
        }
        if (ok) return true;
    } while (std::ranges::next_permutation(order).found);
    return false;
}

template <class Spec>
void small_histories(const Spec& spec) {
    int possible = 0, impossible = 0;
    for (std::uint64_t seed = 1; seed <= 150 * much; ++seed) {
        CAPTURE(seed);
        auto history = random_history(spec, 3, 6, 70, seed);
        std::mt19937_64 random(seed);
        if (auto& thread = history[random() % 3]; seed % 3 != 0 && !thread.empty()) thread[random() % thread.size()].what.value = static_cast<int>(random() % 4);
        const bool expected = try_every_order(spec, history);
        ++(expected ? possible : impossible);
        REQUIRE(is_linearizable(spec, history) == expected);
    }
    CHECK(possible > 10);
    CHECK(impossible > 10);
}

struct TooManySteps {};
template <class Spec>
struct Limited : Spec {
    std::uint64_t* left;
    bool step(typename Spec::State& s, const typename Spec::Operation& o) const {
        if ((*left)-- == 0) throw TooManySteps{};
        return Spec::step(s, o);
    }
};
// The number of steps is limited, and not the time.
template <class Spec>
void check_long(const Spec& spec, const History<typename Spec::Operation>& history, bool expected) {
    std::uint64_t left = 5'000'000;
    std::optional<bool> answer;
    try {
        answer = is_linearizable(Limited<Spec>{spec, &left}, history);
    } catch (const TooManySteps&) {  // no answer
    }
    REQUIRE_MESSAGE(answer.has_value(), "more than 5 million steps: does the search look at the same situation again and again?");
    CHECK(*answer == expected);
}

}  // namespace

TEST_CASE("task7 small histories") {
    CHECK(is_linearizable(QueueSpec{}, History<QueueSpec::Operation>{}));
    CHECK(is_linearizable(QueueSpec{}, History<QueueSpec::Operation>(8)));
    small_histories(RegisterSpec{});
    small_histories(QueueSpec{.capacity = 2});
    small_histories(QueueSpec{.capacity = 2, .strict = false});
}
TEST_CASE("task7 the order of time counts") {
    // A read that began after a write was done must not see the old value.
    using Kind = RegisterSpec::Kind;
    const auto write = [](std::uint64_t call, std::uint64_t done) { return Event<RegisterSpec::Operation>{{.kind = Kind::write, .value = 1}, call, done}; };
    const auto read = [](int value, std::uint64_t call, std::uint64_t done) { return Event<RegisterSpec::Operation>{{.kind = Kind::read, .value = value}, call, done}; };
    CHECK(is_linearizable(RegisterSpec{}, {{write(1, 4)}, {read(0, 2, 3)}}));
    CHECK(is_linearizable(RegisterSpec{}, {{write(1, 4)}, {read(1, 2, 3)}}));
    CHECK_FALSE(is_linearizable(RegisterSpec{}, {{write(1, 2)}, {read(0, 3, 4)}}));
    CHECK(is_linearizable(RegisterSpec{}, {{write(1, 6)}, {read(0, 2, 3), read(1, 4, 5)}}));
    CHECK_FALSE(is_linearizable(RegisterSpec{}, {{write(1, 6)}, {read(1, 2, 3), read(0, 4, 5)}}));
}
TEST_CASE("task7 long histories") {
    const std::size_t operations = 1'000 * much;
    for (unsigned overlap : {20u, 95u}) {
        CAPTURE(overlap);
        for (std::uint64_t seed = 1; seed <= 3; ++seed) {
            CAPTURE(seed);
            check_long(RegisterSpec{}, random_history(RegisterSpec{}, 4, operations, overlap, seed), true);
            auto history = random_history(QueueSpec{}, 4, operations, overlap, seed);
            check_long(QueueSpec{}, history, true);
            // Near the end, a value comes out that nobody has put in.
            auto& last = history[0];
            const auto pop = std::find_if(last.rbegin(), last.rend(), [](const auto& e) { return e.what.kind == QueueSpec::Kind::pop && e.what.ok; });
            REQUIRE(pop != last.rend());
            pop->what.value = 5'000;
            check_long(QueueSpec{}, history, false);
        }
    }
}

// ---------------------------------------------------------------- Task 8: scenarios

namespace {

using Scenarios = std::vector<model::Scenario>;

// The structure is correct: the checker looks at every execution of every scenario.
void silent(const char* name, const Scenarios& scenarios) {
    CAPTURE(name);
    REQUIRE_MESSAGE(!scenarios.empty(), "there is no scenario");
    for (std::size_t i = 0; i < scenarios.size(); ++i) {
        const model::Result r = model::check(scenarios[i], {.executions = 200'000});
        CHECK_MESSAGE(r.ok, "scenario " << i + 1 << " fails for a correct structure: " << r.what << "\n" << r.trace);
        CHECK_MESSAGE((!r.ok || r.complete), "scenario " << i + 1 << " is too large: after 200,000 executions, the checker had not seen all of them");
    }
}
// The structure has a bug: at least one scenario must fail.
void found(const char* bug, const Scenarios& scenarios) {
    REQUIRE_MESSAGE(!scenarios.empty(), "there is no scenario");
    const bool any = std::ranges::any_of(scenarios, [](const model::Scenario& s) { return !model::check(s, {.executions = 20'000}).ok; });
    CHECK_MESSAGE(any, "no scenario finds the bug " << bug);
}

}  // namespace

TEST_CASE("task8 rings") {
    using enum mutants::RingBug;
    silent("mutants::FlagRing", ring_scenarios<mutants::FlagRing<Model, int>>());
    found("flag_too_early", ring_scenarios<mutants::FlagRing<Model, int, flag_too_early>>());
    found("weak_flag", ring_scenarios<mutants::FlagRing<Model, int, weak_flag>>());
    found("free_too_early", ring_scenarios<mutants::FlagRing<Model, int, free_too_early>>());
    found("weak_free", ring_scenarios<mutants::FlagRing<Model, int, weak_free>>());
    found("no_look", ring_scenarios<mutants::FlagRing<Model, int, no_look>>());
    silent("your SpscRing", ring_scenarios<SpscRing<Model, int>>());
}
TEST_CASE("task8 queues") {
    using enum mutants::QueueBug;
    silent("mutants::LockQueue", queue_scenarios<mutants::LockQueue<Model, int>>());
    found("two_steps", queue_scenarios<mutants::LockQueue<Model, int, two_steps>>());
    found("weak_lock", queue_scenarios<mutants::LockQueue<Model, int, weak_lock>>());
    found("weak_unlock", queue_scenarios<mutants::LockQueue<Model, int, weak_unlock>>());
    found("early_look", queue_scenarios<mutants::LockQueue<Model, int, early_look>>());
    silent("your MpmcQueue", queue_scenarios<MpmcQueue<Model, int>>());
}
TEST_CASE("task8 deques") {
    using enum mutants::DequeBug;
    silent("mutants::CilkDeque", deque_scenarios<mutants::CilkDeque<Model, int>>());
    found("no_fence", deque_scenarios<mutants::CilkDeque<Model, int, no_fence>>());
    found("weak_push", deque_scenarios<mutants::CilkDeque<Model, int, weak_push>>());
    found("weak_pop", deque_scenarios<mutants::CilkDeque<Model, int, weak_pop>>());
    found("lost_check", deque_scenarios<mutants::CilkDeque<Model, int, lost_check>>());
    found("no_lock", deque_scenarios<mutants::CilkDeque<Model, int, no_lock>>());
    silent("your WorkDeque", deque_scenarios<WorkDeque<Model, int>>());
}
TEST_CASE("task8 reclaimers") {
    using enum mutants::PhasesBug;
    silent("mutants::Phases", reclaim_scenarios<mutants::Phases<Model>>());
    found("DeleteNow", reclaim_scenarios<DeleteNow<Model>>());
    found("one_change", reclaim_scenarios<mutants::Phases<Model, one_change>>());
    found("no_fence_read", reclaim_scenarios<mutants::Phases<Model, no_fence_read>>());
    found("no_fence_free", reclaim_scenarios<mutants::Phases<Model, no_fence_free>>());
    found("weak_leave", reclaim_scenarios<mutants::Phases<Model, weak_leave>>());
    silent("your Epochs", reclaim_scenarios<Epochs<Model>>());
}
TEST_CASE("task8 bells") {
    using enum mutants::BellBug;
    silent("mutants::Bell", bell_scenarios<mutants::Bell<Model>>());
    found("no_fence_sleep", bell_scenarios<mutants::Bell<Model, no_fence_sleep>>());
    found("no_fence_wake", bell_scenarios<mutants::Bell<Model, no_fence_wake>>());
    found("no_change", bell_scenarios<mutants::Bell<Model, no_change>>());
    silent("Parking", bell_scenarios<Parking<Model>>());
}

// ---------------------------------------------------------------- Bonus: hazard pointers

TEST_CASE("bonus: hazard pointers hold back one node for each reader") {
    struct Pointers {
        Real::atomic<Counted*> node{nullptr};
    };
    {
        HazardPointers<Real> h(2, 1);
        Pointers p;
        p.node.store(new Counted);
        const auto guard = h.enter(1);
        Counted* const mine = guard.protect(p.node);
        h.retire(0, p.node.exchange(nullptr));
        for (int i = 0; i < 100; ++i) h.retire(0, new Counted);
        CHECK(mine != nullptr);
        CHECK_MESSAGE(Counted::alive.load() == 1, "a reader that sleeps holds back one node, and not all of them");
    }
    CHECK(Counted::alive.load() == 0);
}
TEST_CASE("bonus: hazard pointers, every order of a small program") {
    const auto scenario = [](model::Run& run) {
        struct Shared {
            HazardPointers<Model> hazards{2, 1};
            Stack<Model, int, HazardPointers<Model>> stack{hazards};
        };
        auto& s = run.share<Shared>();
        s.stack.push(1);
        run.thread("A", [&s] { (void)s.stack.top(0); });
        run.thread("B", [&s] {
            s.stack.push(2);
            (void)s.stack.pop(1);
            (void)s.stack.pop(1);
        });
    };
    const model::Result r = model::check(scenario, {.executions = 12'000 * much});
    CHECK_MESSAGE(r.ok, r.trace);
}
TEST_CASE("bonus: hazard pointers, readers and writers") {
    // A walk along a list needs more than one hazard, so here is only the stack.
    reclaimer_with_threads<HazardPointers<Real>>([](auto&, auto& stack, unsigned me, Key) {
        const auto top = stack.top(me);
        return !top || *top == 0 || *top == 7;
    });
}
