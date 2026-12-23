// Speed goals for week 38. Run in the release build: ./w38_bench [task]
//
// OMP_NUM_THREADS says how many threads there are (the grader uses 4). Each thread
// runs on a core of its own, if there are enough of them. Task 8 has no goal: its
// tests are the goal.
//
// All goals are provisional: they come from reasoning, and not from a calibration
// (cpp/CALIBRATION.md). Calibrate them on the course machine.
#include <algorithm>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <format>
#include <memory>
#include <numeric>
#include <optional>
#include <print>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>
#include <vector>

#include "baseline.hpp"
#include "cores.hpp"
#include "mutants.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w38;

namespace {

// If a benchmark does not end, a value or a wake-up is lost. Then the line of the
// task says so.
std::string hangs(std::string_view task) { return std::format("{:<32} WRONG: it does not come to its end (run the tests)", task); }

// What one thread adds up, on a cache line of its own.
struct alignas(cache_line) Sum {
    std::uint64_t value = 0;
};
std::uint64_t total(const std::vector<Sum>& sums) {
    return std::accumulate(sums.begin(), sums.end(), std::uint64_t{0}, [](std::uint64_t t, const Sum& s) { return t + s.value; });
}

// The i-th number of a sequence that looks random. No number comes two times.
std::uint64_t number(std::uint64_t seed, std::uint64_t i) { return RandomTree::hash(seed + i); }

// ---------------------------------------------------------------- Queues

// One thread puts 2 million numbers into a ring with 1024 slots, and another thread
// takes them out. The result depends on the order.
constexpr std::size_t ring_values = 2'000'000;

template <class Ring>
std::uint64_t one_to_one(std::uint64_t seed) {
    Ring ring(1024);
    std::uint64_t result = 0;
    on_cores(2, [&](unsigned me) {
        int waits = 0;
        if (me == 0) {
            for (std::size_t i = 0; i < ring_values; ++i)
                while (!ring.try_push(number(seed, i))) wait_a_little(waits);
            return;
        }
        std::uint64_t sum = 0;
        for (std::size_t i = 0; i < ring_values; ++i) {
            std::optional<std::uint64_t> v = ring.try_pop();
            for (; !v; v = ring.try_pop()) wait_a_little(waits);
            sum = sum * 31 + *v;
        }
        result = sum;
    });
    return result;
}

bool bench_ring() {
    const Watchdog dog(hangs("task1 SpscRing"));
    std::uint64_t seed = 0, right = 0, want = 0, got = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t s) {
            seed = s, right = 0;
            for (std::size_t i = 0; i < ring_values; ++i) right = right * 31 + number(seed, i);
        },
        [&] { want = one_to_one<baseline::SpscRing<std::uint64_t>>(seed); }, [&] { got = one_to_one<SpscRing<Real, std::uint64_t>>(seed); },
        [&] { return got == right && want == right; }, 9, 381);
    return tira::report("task1 SpscRing", r, 4.0);  // provisional
}

// Half of the threads put a million numbers into a queue with 1024 cells, and the
// other half takes them out.
constexpr std::size_t queue_values = 1'000'000;

template <class Queue>
std::uint64_t many_to_many(std::uint64_t seed, unsigned pairs) {
    Queue queue(1024);
    std::vector<Sum> sums(2 * pairs);
    const std::size_t each = queue_values / pairs;
    on_cores(2 * pairs, [&](unsigned me) {
        int waits = 0;
        std::uint64_t sum = 0;
        for (std::size_t i = 0; i < each; ++i) {
            if (me % 2 == 0) {
                while (!queue.try_push(number(seed, me / 2 * each + i))) wait_a_little(waits);
            } else {
                std::optional<std::uint64_t> v = queue.try_pop();
                for (; !v; v = queue.try_pop()) wait_a_little(waits);
                sum += *v;
            }
        }
        sums[me].value = sum;
    });
    return total(sums);
}

bool bench_queue() {
    const Watchdog dog(hangs("task2 MpmcQueue"));
    const unsigned pairs = std::max(1u, tira::threads() / 2);
    std::uint64_t seed = 0, right = 0, want = 0, got = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t s) {
            seed = s, right = 0;
            for (std::size_t i = 0; i < queue_values / pairs * pairs; ++i) right += number(seed, i);
        },
        [&] { want = many_to_many<baseline::MutexQueue<std::uint64_t>>(seed, pairs); }, [&] { got = many_to_many<MpmcQueue<Real, std::uint64_t>>(seed, pairs); },
        [&] { return got == right && want == right; }, 9, 382);
    return tira::report("task2 MpmcQueue", r, 1.3);  // provisional
}

// ---------------------------------------------------------------- Work

// The owner puts up to 8 values in and takes up to 8 out, again and again, as a
// thread of a scheduler does. All other threads steal: with a value they have some
// work to do, and without one they wait a moment.
constexpr std::size_t deque_values = 2'000'000;

template <class Deque>
std::uint64_t owner_and_thieves(std::uint64_t seed, unsigned threads) {
    Deque deque;
    std::vector<Sum> sums(threads);
    alignas(cache_line) std::atomic<bool> stop{false};
    on_cores(threads, [&](unsigned me) {
        std::uint64_t sum = 0;
        if (me == 0) {
            std::uint64_t random = seed;
            for (std::size_t i = 0; i < deque_values;) {
                random = RandomTree::hash(random);
                for (std::uint64_t n = 1 + random % 8; n > 0 && i < deque_values; --n) deque.push(number(seed, i++));
                for (std::uint64_t n = 1 + random / 8 % 8; n > 0; --n) sum += deque.pop().value_or(0);
            }
            while (const auto v = deque.pop()) sum += *v;
            stop.store(true, std::memory_order_release);
        } else {
            while (!stop.load(std::memory_order_acquire)) {
                if (const auto v = deque.steal()) {
                    sum += *v;
                    std::uint64_t work = *v;
                    for (int i = 0; i < 200; ++i) work = RandomTree::hash(work);
                    tira::keep(work);
                } else {
                    for (int i = 0; i < 20; ++i) Real::pause();
                }
            }
        }
        sums[me].value = sum;
    });
    return total(sums);
}

bool bench_deque() {
    const Watchdog dog(hangs("task3 WorkDeque"));
    std::uint64_t seed = 0, right = 0, want = 0, got = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t s) {
            seed = s, right = 0;
            for (std::size_t i = 0; i < deque_values; ++i) right += number(seed, i);
        },
        [&] { want = owner_and_thieves<baseline::MutexDeque<std::uint64_t>>(seed, tira::threads()); },
        [&] { got = owner_and_thieves<WorkDeque<Real, std::uint64_t>>(seed, tira::threads()); }, [&] { return got == right && want == right; }, 9, 383);
    return tira::report("task3 WorkDeque", r, 2.0);  // provisional
}

// Count the nodes of a tree that nobody knows, with a task for each node: about
// 200,000 of them.
template <class S>
std::uint64_t count_with(const RandomTree& tree, unsigned threads) {
    S scheduler(threads);
    std::uint64_t count = 0;
    scheduler.run([&] { count = count_nodes(scheduler, tree, tree.root()); });
    return count;
}

bool bench_scheduler() {
    const Watchdog dog(hangs("task4 Scheduler"));
    RandomTree tree{.top = 4'000};
    std::uint64_t right = 0, want = 0, got = 0;
    auto r = tira::compare_fresh([&](std::uint64_t seed) { tree.seed = seed, right = count_nodes(tree, tree.root()); },
                                 [&] { want = count_with<baseline::CentralScheduler>(tree, tira::threads()); },
                                 [&] { got = count_with<Scheduler>(tree, tira::threads()); }, [&] { return got == right && want == right; }, 9, 384);
    return tira::report("task4 Scheduler", r, 2.0);  // provisional
}

// ---------------------------------------------------------------- Readers

// A table with 65,536 keys. 95 of 100 operations look for a key, and the others
// replace its value, so that the old node must go back.
constexpr std::size_t table_keys = 1 << 16, table_calls = 500'000;

struct EpochTable {
    explicit EpochTable(unsigned slots) : epochs(slots), table(epochs, table_keys) {}
    Epochs<Real> epochs;
    Table<Real, Epochs<Real>> table;
};

// How many finds returned a value that belongs to the key.
template <class T>
std::uint64_t look_up(T& table, std::uint64_t seed, unsigned threads) {
    std::vector<Sum> sums(threads);
    on_cores(threads, [&](unsigned me) {
        std::uint64_t good = 0;
        for (std::size_t i = 0; i < table_calls; ++i) {
            const std::uint64_t random = number(seed, me * table_calls + i);
            const Key key = random % table_keys;
            if (i % 20 == 0) table.put(me, key, key << 32 | random >> 32);
            else if (const auto v = table.find(me, key)) good += *v >> 32 == key;
        }
        sums[me].value = good;
    });
    return total(sums);
}

bool bench_epochs() {
    const Watchdog dog(hangs("task5 Epochs"));
    const unsigned threads = tira::threads();
    std::unique_ptr<baseline::SharedTable> shared;
    std::unique_ptr<EpochTable> mine;
    std::uint64_t seed = 0, want = 0, got = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t s) {
            seed = s;
            shared = std::make_unique<baseline::SharedTable>(table_keys);
            mine = std::make_unique<EpochTable>(threads);
            for (Key k = 0; k < table_keys; ++k) shared->put(0, k, k << 32), mine->table.put(0, k, k << 32);
        },
        [&] { want = look_up(*shared, seed, threads); }, [&] { got = look_up(mine->table, seed, threads); },
        [&] { return want == threads * (table_calls - table_calls / 20) && got == want; }, 9, 385);
    return tira::report("task5 Epochs", r, 5.0);  // provisional
}

// A tree with a million keys. 95 of 100 operations look for one of them, and the
// others insert a new key. So the tree grows from round to round.
constexpr std::size_t tree_keys = 1 << 20, tree_calls = 200'000;

template <class Tree>
std::uint64_t use_tree(Tree& tree, std::uint64_t seed, std::uint64_t first_new, unsigned threads) {
    std::vector<Sum> sums(threads);
    on_cores(threads, [&](unsigned me) {
        std::uint64_t good = 0;
        for (std::size_t i = 0; i < tree_calls; ++i) {
            if (i % 20 == 0) {
                const Key key = number(0, first_new + me * (tree_calls / 20) + i / 20);
                good += tree.insert(key, ~key);
            } else {
                const Key key = number(0, number(seed, me * tree_calls + i) % tree_keys);
                good += tree.find(key) == ~key;
            }
        }
        sums[me].value = good;
    });
    return total(sums);
}

bool bench_tree() {
    const Watchdog dog(hangs("task6 OlcTree"));
    const unsigned threads = tira::threads();
    baseline::CoupledTree coupled;
    OlcTree<Real> mine;
    for (std::size_t i = 0; i < tree_keys; ++i) {
        const Key key = number(0, i);
        coupled.insert(key, ~key), mine.insert(key, ~key);
    }
    std::uint64_t seed = 0, keys = tree_keys, want = 0, got = 0;
    auto r = tira::compare_fresh([&](std::uint64_t s) { seed = s; }, [&] { want = use_tree(coupled, seed, keys, threads); }, [&] { got = use_tree(mine, seed, keys, threads); },
                                 [&] {
                                     keys += threads * (tree_calls / 20);
                                     return want == threads * tree_calls && got == want && mine.size() == keys;
                                 },
                                 9, 386);
    return tira::report("task6 OlcTree", r, 3.0);  // provisional
}

// ---------------------------------------------------------------- Histories and scenarios

// A history of four threads. If it is broken, the last operation of the kind `reads`
// of one thread returned a value that nobody has written.
template <class Spec>
History<typename Spec::Operation> make_history(const Spec& spec, std::size_t operations, typename Spec::Kind reads, bool broken, std::uint64_t seed) {
    auto history = random_history(spec, 4, operations, 60, seed);
    auto& thread = history[seed % 4];
    const auto last = std::find_if(thread.rbegin(), thread.rend(), [reads](const auto& e) { return e.what.kind == reads && e.what.ok; });
    if (broken && last != thread.rend()) last->what.value = 5'000;
    return history;
}

// 100 histories of a queue and 100 of a register, and half of them are broken. They
// are short, because the search without a memo needs so many steps.
bool bench_histories() {
    const Watchdog dog(hangs("task7 is_linearizable"));
    constexpr std::size_t count = 100;
    std::vector<History<QueueSpec::Operation>> queues(count);
    std::vector<History<RegisterSpec::Operation>> registers(count);
    std::vector<bool> want, got;
    const auto answers = [&](auto check) {
        std::vector<bool> all;
        for (const auto& h : queues) all.push_back(check(QueueSpec{}, h));
        for (const auto& h : registers) all.push_back(check(RegisterSpec{}, h));
        return all;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            for (std::size_t i = 0; i < count; ++i) {
                queues[i] = make_history(QueueSpec{}, 26, QueueSpec::Kind::pop, i % 2 == 0, number(seed, i));
                registers[i] = make_history(RegisterSpec{}, 24, RegisterSpec::Kind::read, i % 2 == 0, number(seed, count + i));
            }
        },
        [&] { want = answers([](const auto& spec, const auto& h) { return baseline::search(spec, h); }); },
        [&] { got = answers([](const auto& spec, const auto& h) { return is_linearizable(spec, h); }); }, [&] { return got == want; }, 9, 387);
    return tira::report("task7 is_linearizable", r, 20.0);  // provisional
}

// How many executions the checker needs with your scenarios, until it finds a bug.
struct Search {
    int bugs = 0, found = 0;
    std::uint64_t most = 0;
    void look(const std::vector<model::Scenario>& scenarios) {
        ++bugs;
        std::uint64_t executions = 0;
        for (const model::Scenario& s : scenarios) {
            const model::Result r = model::check(s, {.executions = 20'000});
            if (!r.ok) {
                ++found, most = std::max(most, executions + r.found);
                return;
            }
            executions += r.executions;
        }
    }
};
// Calls f with the numbers 1, ..., n as constants: the bugs of one structure in mutants.hpp.
template <std::size_t n, class F>
void each_bug(F f) {
    [&]<std::size_t... i>(std::index_sequence<i...>) { (f(std::integral_constant<std::size_t, i + 1>{}), ...); }(std::make_index_sequence<n>{});
}

bool bench_scenarios() {
    using namespace mutants;
    Search search;
    each_bug<5>([&](auto bug) { search.look(ring_scenarios<FlagRing<Model, int, RingBug{bug.value}>>()); });
    each_bug<4>([&](auto bug) { search.look(queue_scenarios<LockQueue<Model, int, QueueBug{bug.value}>>()); });
    each_bug<5>([&](auto bug) { search.look(deque_scenarios<CilkDeque<Model, int, DequeBug{bug.value}>>()); });
    each_bug<4>([&](auto bug) { search.look(reclaim_scenarios<Phases<Model, PhasesBug{bug.value}>>()); });
    search.look(reclaim_scenarios<DeleteNow<Model>>());
    each_bug<3>([&](auto bug) { search.look(bell_scenarios<Bell<Model, BellBug{bug.value}>>()); });
    std::println("{:<32} your scenarios find {} of {} bugs, each one in at most {} executions (no goal: the tests are the goal)", "task8 scenarios", search.found, search.bugs,
                 search.most);
    return true;
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_ring},
                             {"task2", bench_queue},
                             {"task3", bench_deque},
                             {"task4", bench_scheduler},
                             {"task5", bench_epochs},
                             {"task6", bench_tree},
                             {"task7", bench_histories},
                             {"task8", bench_scenarios}}}
        .run(argc, argv);
}
