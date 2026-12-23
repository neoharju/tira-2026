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
#include <map>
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

// A tree in which only one thread writes each key, with larger and larger values. So the
// order of the writes is known, as in week 32, and we can check each answer at once. The
// writer says when it calls an insert and when the insert is done. A reader that knows
// that an insert is done must see its value, or a newer one that was called meanwhile.
//
// (Why no clock, as for the queues? A find only loads. By the rules of C++, a load can
// return an old value although the new one was stored earlier, if nothing told the reader
// about it. Here `done` tells it.)
template <class Tree>
class WatchedTree {
    struct Writes {
        Model::atomic<int> called{0}, done{0};
        bool at_run_time = false;  // false: only the first value, from before the threads
        int first = 0;             // 0: the key is not there
    };

public:
    // Before the threads start: `old` keys are in the tree, and the `later` ones will be written.
    WatchedTree(const std::vector<Key>& old, const std::vector<Key>& later) {
        for (const Key k : old) {
            tree_.insert(k, 1);
            writes_[k].first = 1;
        }
        for (const Key k : later) {
            Writes& w = writes_[k];
            Model::name(w.called, "called", k);
            Model::name(w.done, "done", k);
            w.called.store(w.first, std::memory_order_relaxed);
            w.done.store(w.first, std::memory_order_relaxed);
            w.at_run_time = true;
        }
    }

    void insert(Key key, int value) {
        Writes& w = writes_.at(key);
        w.called.store(value, std::memory_order_release);
        tree_.insert(key, static_cast<Value>(value));
        w.done.store(value, std::memory_order_release);
    }
    void find(Key key) {
        const int least = done(key);
        const std::optional<Value> value = tree_.find(key);
        model::require(value.has_value() || least == 0, "find does not see a key that is there");
        model::require(fits(key, value.value_or(0), least), "find returns a wrong value");
    }
    void scan(Key lo, Key hi) {
        std::map<Key, int> least;
        for (const auto& [key, w] : writes_)
            if (key >= lo && key <= hi) least[key] = done(key);
        std::vector<std::pair<Key, Value>> out;
        tree_.scan(lo, hi, out);
        std::map<Key, Value> seen;
        for (std::size_t i = 0; i < out.size(); ++i) {
            model::require(i == 0 || out[i - 1].first < out[i].first, "the keys of a scan are not increasing");
            model::require(least.contains(out[i].first), "a scan returns a key outside of its range, or one that nobody inserts");
            seen.insert(out[i]);
        }
        for (const auto& [key, value] : least) {
            const auto it = seen.find(key);
            model::require(it != seen.end() || value == 0, "a scan does not see a key that is there");
            model::require(fits(key, it == seen.end() ? 0 : it->second, value), "a scan returns a wrong value");
        }
    }
    // When all threads are done.
    void check() {
        tree_.validate();
        for (const auto& [key, w] : writes_) find(key);
    }

private:
    int done(Key key) const {
        const Writes& w = writes_.at(key);
        return w.at_run_time ? w.done.load(std::memory_order_acquire) : w.first;
    }
    bool fits(Key key, Value value, int least) const {
        const Writes& w = writes_.at(key);
        const int most = w.at_run_time ? w.called.load(std::memory_order_acquire) : w.first;
        return value >= static_cast<Value>(least) && value <= static_cast<Value>(most);
    }

    Tree tree_;
    std::map<Key, Writes> writes_;  // for each key that the program uses
};

// A tree with few keys. The keys 10, 20, ... are there from the start. The finds look for
// them, and for keys that another thread inserts at the same time.
template <class Tree>
Program random_tree_program(std::uint64_t seed) {
    enum class Kind { find, scan, insert };
    struct Op {
        Kind kind;
        Key key;
        int value;
    };
    std::mt19937_64 r(seed);
    std::vector<Key> old(2 + r() % 6);
    for (std::size_t i = 0; i < old.size(); ++i) old[i] = 10 * (i + 1);
    std::vector<Key> later;
    std::map<Key, std::size_t> writer;  // which thread writes this key
    std::vector<std::vector<Op>> todo(2 + r() % 2);
    int value = 1;
    for (std::size_t t = 0; t < todo.size(); ++t) {
        for (std::size_t i = 0, n = 1 + r() % 2; i < n; ++i) {
            const Kind kind = t == 0 ? static_cast<Kind>(r() % 2) : t == 1 ? Kind::insert : static_cast<Kind>(r() % 3);
            Key key = old[r() % old.size()];
            if (kind == Kind::insert) {
                while (r() % 4 > 0 || (writer.contains(key) && writer[key] != t)) key = 1 + r() % (old.back() + 5);
                if (writer.emplace(key, t).second) later.push_back(key);
            }
            todo[t].push_back({kind, key, ++value});
        }
    }
    std::string text = std::format("the keys 10 ... {}", old.back());
    for (std::size_t t = 0; t < todo.size(); ++t) {
        text += std::format("; {}:", thread_names[t]);
        for (Op& o : todo[t]) {
            if (o.kind == Kind::find && r() % 2 == 0) o.key = later[r() % later.size()];
            text += std::format(" {}({})", o.kind == Kind::find ? "find" : o.kind == Kind::scan ? "scan from " : "insert", o.key);
        }
    }
    auto scenario = [todo = std::move(todo), old = std::move(old), later = std::move(later)](model::Run& run) {
        auto& tree = run.share<WatchedTree<Tree>>(old, later);
        for (std::size_t t = 0; t < todo.size(); ++t) {
            run.thread(thread_names[t], [&tree, &mine = todo[t], hi = old.back()] {
                for (const Op& o : mine) {
                    if (o.kind == Kind::insert) tree.insert(o.key, o.value);
                    else if (o.kind == Kind::find) tree.find(o.key);
                    else tree.scan(o.key, hi);
                }
            });
        }
        run.finally([&tree] { tree.check(); });
    };
    return {std::move(scenario), std::move(text)};
}

}  // namespace w38::programs
