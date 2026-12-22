// Week 38: small random programs for the model checker (given). The tests of tasks
// 1, 2, 3, 5 and 6 use them, and so does w38_orders.
//
// Nobody can write a scenario for every bug, so here a random number writes them:
// two or three threads with a few operations each. The checker runs such a program,
// and for a queue it also records the history. In the end the history must be
// possible (task 7). The idea is from Line-Up (Burckhardt and others, 2010).
#pragma once
#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <format>
#include <optional>
#include <random>
#include <string>
#include <utility>
#include <vector>

#include "baseline.hpp"
#include "history.hpp"
#include "model.hpp"
#include "structures.hpp"
#include "tree.hpp"

namespace w38::programs {

// A scenario, and what it does in words, for the messages of the tests.
struct Program {
    model::Scenario scenario;
    std::string text;
};

inline constexpr std::array<const char*, 4> thread_names = {"A", "B", "C", "D"};

// ---------------------------------------------------------------- Queues and deques

using QueueOp = QueueSpec::Operation;  // before the program runs: what a thread should do. After it: also what it got.

// Q is a queue with try_push and try_pop, or a deque with push, pop and steal.
template <class Q>
QueueOp call(Q& q, QueueOp o) {
    std::optional<int> got;
    if constexpr (requires { q.steal(); }) {
        if (o.kind == QueueSpec::Kind::push) q.push(o.value);
        else got = o.kind == QueueSpec::Kind::unpush ? q.pop() : q.steal();
        o.ok = o.kind == QueueSpec::Kind::push || got.has_value();
    } else {
        if (o.kind == QueueSpec::Kind::push) o.ok = q.try_push(o.value);
        else got = q.try_pop();
        if (o.kind != QueueSpec::Kind::push) o.ok = got.has_value();
    }
    if (o.kind != QueueSpec::Kind::push) o.value = got.value_or(0);
    return o;
}

template <class Q>
Program queue_program(std::vector<std::vector<QueueOp>> todo, std::size_t capacity) {
    std::string text = std::format("capacity {}", capacity);
    for (std::size_t t = 0; t < todo.size(); ++t) {
        text += std::format("; {}:", thread_names[t]);
        for (const QueueOp& o : todo[t])
            text += o.kind == QueueSpec::Kind::push ? std::format(" push({})", o.value) : !requires(Q q) { q.steal(); } || o.kind == QueueSpec::Kind::unpush ? " pop" : " steal";
    }
    auto scenario = [todo = std::move(todo), capacity](model::Run& run) {
        struct Shared {
            Shared(std::size_t c, std::size_t threads) : queue(c), history(threads + 1) {}
            Q queue;
            History<QueueOp> history;  // the last thread is the one that empties the queue in the end
            bool step(std::size_t thread, QueueOp o) {
                const std::uint64_t start = model::now();
                o = call(queue, o);
                history[thread].push_back({o, start, model::now()});
                return o.ok;
            }
        };
        Shared& s = run.share<Shared>(capacity, todo.size());
        for (std::size_t t = 0; t < todo.size(); ++t) {
            run.thread(thread_names[t], [&s, &mine = todo[t], t] {
                for (const QueueOp& o : mine) s.step(t, o);
            });
        }
        run.finally([&s, capacity, n = todo.size()] {
            while (s.step(n, {.kind = QueueSpec::Kind::pop})) {}
            int in = 0, out = 0;
            for (const auto& thread : s.history)
                for (const auto& e : thread) (e.what.kind == QueueSpec::Kind::push ? in : out) += e.what.ok;
            model::require(in == out, in > out ? "a value is lost" : "a value came out two times");
            const QueueSpec spec{.capacity = requires(Q q) { q.steal(); } ? 8 : static_cast<std::uint32_t>(capacity), .strict = false};
            model::require(baseline::search(spec, s.history), "no order of the operations gives these results");
        });
    };
    return {std::move(scenario), std::move(text)};
}

// One thread puts values in, and one takes them out.
template <class Ring>
Program random_ring_program(std::uint64_t seed) {
    std::mt19937_64 r(seed);
    std::vector<std::vector<QueueOp>> todo(2);
    for (int i = 0, n = 2 + static_cast<int>(r() % 3); i < n; ++i) todo[0].push_back({.kind = QueueSpec::Kind::push, .value = i + 1});
    todo[1].assign(1 + r() % 3, {.kind = QueueSpec::Kind::pop});
    return queue_program<Ring>(std::move(todo), std::size_t{1} << r() % 3);
}
// Each thread puts values in and takes values out.
template <class Queue>
Program random_queue_program(std::uint64_t seed) {
    std::mt19937_64 r(seed);
    std::vector<std::vector<QueueOp>> todo(2 + r() % 2);
    int value = 0;
    for (auto& thread : todo) {
        for (std::size_t i = 0, n = todo.size() == 2 ? 2 + r() % 2 : 1 + r() % 2; i < n; ++i) {
            if (r() % 5 < 3) thread.push_back({.kind = QueueSpec::Kind::push, .value = ++value});
            else thread.push_back({.kind = QueueSpec::Kind::pop});
        }
    }
    return queue_program<Queue>(std::move(todo), std::size_t{2} << r() % 2);
}
// The first thread is the owner, and the others steal.
template <class Deque>
Program random_deque_program(std::uint64_t seed) {
    std::mt19937_64 r(seed);
    std::vector<std::vector<QueueOp>> todo(2 + r() % 2);
    int value = 0;
    for (std::size_t i = 0, n = 3 + r() % 3; i < n; ++i) {
        if (i == 0 || r() % 2 == 0) todo[0].push_back({.kind = QueueSpec::Kind::push, .value = ++value});
        else todo[0].push_back({.kind = QueueSpec::Kind::unpush});
    }
    for (std::size_t t = 1; t < todo.size(); ++t) todo[t].assign(todo.size() == 2 ? 1 + r() % 2 : 1, {.kind = QueueSpec::Kind::pop});
    return queue_program<Deque>(std::move(todo), std::size_t{1} << r() % 3);  // it can grow
}

// ---------------------------------------------------------------- Reclaimers

// Two tables with one bucket each, and one reclaimer for both.
template <class Reclaim>
struct TwoTables {
    explicit TwoTables(unsigned slots) : reclaim(slots, 1), first(reclaim, 1), second(reclaim, 1) {}
    Reclaim reclaim;
    Table<Model, Reclaim> first, second;
};
// Some threads look for keys, and others put and erase them. The checker itself finds
// a node that is used after it was freed.
template <class Reclaim>
Program random_table_program(std::uint64_t seed) {
    enum class Kind { find, put, erase };
    struct Op {
        Kind kind;
        bool first;
        Key key;
        Value value;
    };
    std::mt19937_64 r(seed);
    std::vector<std::vector<Op>> todo(2 + r() % 2);
    std::string text;
    Value value = 10;
    for (std::size_t t = 0; t < todo.size(); ++t) {
        text += std::format("{}{}:", t == 0 ? "" : "; ", thread_names[t]);
        for (std::size_t i = 0, n = todo.size() == 2 ? 2 + r() % 2 : 1 + r() % 2; i < n; ++i) {
            const Op o{t == 0 ? Kind::find : static_cast<Kind>(r() % 3), t < 2 || r() % 2 == 0, 1 + r() % 2, ++value};
            todo[t].push_back(o);
            text += std::format(" {}.{}({})", o.first ? "first" : "second", o.kind == Kind::find ? "find" : o.kind == Kind::put ? "put" : "erase", o.key);
        }
    }
    auto scenario = [todo = std::move(todo)](model::Run& run) {
        auto& s = run.share<TwoTables<Reclaim>>(static_cast<unsigned>(todo.size()));
        for (Key k : {1, 2}) s.first.put(0, k, k), s.second.put(0, k, k);
        for (std::size_t t = 0; t < todo.size(); ++t) {
            run.thread(thread_names[t], [&s, &mine = todo[t], slot = static_cast<unsigned>(t)] {
                for (const Op& o : mine) {
                    auto& table = o.first ? s.first : s.second;
                    if (o.kind == Kind::put) table.put(slot, o.key, o.value);
                    else if (o.kind == Kind::erase) table.erase(slot, o.key);
                    else if (const auto v = table.find(slot, o.key)) model::require(*v == o.key || *v > 10, "a value that nobody put into the table");
                }
            });
        }
    };
    return {std::move(scenario), std::move(text)};
}

// Four threads: a reader, a writer that removes what the reader looks at, and two
// threads that remove something else. Their retire() can move an epoch on at a bad
// moment: this is the smallest program that we know for one of the fences.
template <class Reclaim>
Program four_threads_program() {
    auto scenario = [](model::Run& run) {
        struct Shared {
            Reclaim reclaim{4, 1};
            Table<Model, Reclaim> table{reclaim, 1}, x{reclaim, 1}, y{reclaim, 1};
        };
        auto& s = run.share<Shared>();
        s.table.put(0, 7, 1), s.x.put(0, 1, 1), s.y.put(0, 1, 1);
        run.thread("A", [&s] { model::require(s.table.find(0, 7).has_value(), "the key is gone"); });
        run.thread("B", [&s] { s.table.put(1, 7, 2); });
        run.thread("C", [&s] { s.x.put(2, 1, 2); });
        run.thread("D", [&s] { s.y.put(3, 1, 2); });
    };
    return {std::move(scenario), "A: find(7); B: put(7) in the same table; C and D: put(1) in tables of their own"};
}

// ---------------------------------------------------------------- Trees

// A tree with room for 3 keys in each node. The keys 10, 20, ... are there from the
// start, so every find and every scan must see them.
template <class Tree>
Program random_tree_program(std::uint64_t seed) {
    enum class Kind { find, scan, insert };
    struct Op {
        Kind kind;
        Key key;
    };
    std::mt19937_64 r(seed);
    const Key old_keys = 2 + r() % 6;
    std::vector<std::vector<Op>> todo(2 + r() % 2);
    std::string text = std::format("the keys 10 ... {}", 10 * old_keys);
    for (std::size_t t = 0; t < todo.size(); ++t) {
        text += std::format("; {}:", thread_names[t]);
        for (std::size_t i = 0, n = 1 + r() % 2; i < n; ++i) {
            const Kind kind = t == 0 ? static_cast<Kind>(r() % 2) : t == 1 ? Kind::insert : static_cast<Kind>(r() % 3);
            const Op o{kind, kind == Kind::insert ? 1 + r() % (10 * old_keys + 5) : 10 * (1 + r() % old_keys)};
            todo[t].push_back(o);
            text += std::format(" {}({})", kind == Kind::find ? "find" : kind == Kind::scan ? "scan from " : "insert", o.key);
        }
    }
    auto scenario = [todo = std::move(todo), old_keys](model::Run& run) {
        Tree& tree = run.share<Tree>();
        for (Key k = 1; k <= old_keys; ++k) tree.insert(10 * k, 10 * k);
        for (std::size_t t = 0; t < todo.size(); ++t) {
            run.thread(thread_names[t], [&tree, &mine = todo[t], old_keys] {
                for (const Op& o : mine) {
                    if (o.kind == Kind::insert) {
                        tree.insert(o.key, o.key);
                    } else if (o.kind == Kind::find) {
                        const auto v = tree.find(o.key);
                        model::require(v.has_value(), "find does not see a key that was there from the start");
                        model::require(*v == o.key, "find returns a wrong value");
                    } else {
                        std::vector<std::pair<Key, Value>> out;
                        tree.scan(o.key, 10 * old_keys, out);
                        std::size_t seen = 0;
                        for (std::size_t i = 0; i < out.size(); ++i) {
                            model::require(i == 0 || out[i - 1].first < out[i].first, "the keys of a scan are not increasing");
                            model::require(out[i].first == out[i].second, "a scan returns a wrong value");
                            model::require(out[i].first >= o.key && out[i].first <= 10 * old_keys, "a scan returns a key outside of its range");
                            seen += out[i].first % 10 == 0;
                        }
                        model::require(seen >= old_keys - o.key / 10 + 1, "a scan does not see a key that was there from the start");
                    }
                }
            });
        }
        run.finally([&tree, &todo] {
            tree.validate();
            for (const auto& thread : todo)
                for (const Op& o : thread) model::require(o.kind != Kind::insert || tree.find(o.key) == o.key, "an inserted key is lost");
        });
    };
    return {std::move(scenario), std::move(text)};
}

}  // namespace w38::programs
