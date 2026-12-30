// Week 38: histories (given). A history says which operations the threads made,
// when, and what they got. Task 7 asks if a history is possible.
#pragma once
#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <random>
#include <vector>

namespace w38 {

// One operation of one thread. The two times come from one clock for all threads,
// and no time occurs twice.
template <class Operation>
struct Event {
    Operation what;          // the operation, with its result
    std::uint64_t call = 0;  // when the thread called it...
    std::uint64_t done = 0;  // ...and when it had the result: call < done
};

// The operations of each thread, in their order. A thread makes one operation after
// the other: history[t][i].done < history[t][i + 1].call.
template <class Operation>
using History = std::vector<std::vector<Event<Operation>>>;

// A Spec says what an object does if only one thread uses it:
//
//   Operation    an operation, with its result
//   State        what the object remembers. State{} is the start. States can be compared with ==.
//   step(s, o)   would the object give this result in the state s? If it would, the
//                operation takes effect: it changes s. If not, s stays as it is.
//   hash(s)      a number for the state, for a hash table
//   random(s, r) makes an operation that is right in the state s, and changes s
//
// This one is a variable with read, write and compare-exchange.
struct RegisterSpec {
    enum class Kind : std::uint8_t { read, write, compare_exchange };
    struct Operation {
        Kind kind = Kind::read;
        int value = 0;     // that was read or written
        int expected = 0;  // of a compare-exchange
        bool ok = true;    // false: the compare-exchange found another value
    };
    struct State {
        int value = 0;
        bool operator==(const State&) const = default;
    };

    [[nodiscard]] bool step(State& s, const Operation& o) const {
        if (o.kind == Kind::read) return s.value == o.value;
        if (o.kind == Kind::compare_exchange && (s.value == o.expected) != o.ok) return false;
        if (o.ok) s.value = o.value;
        return true;
    }
    [[nodiscard]] std::uint64_t hash(const State& s) const { return static_cast<std::uint64_t>(s.value); }

    [[nodiscard]] Operation random(State& s, std::mt19937_64& r) const {
        Operation o;
        o.kind = static_cast<Kind>(r() % 3);
        o.value = o.kind == Kind::read ? s.value : static_cast<int>(r() % 4);
        o.expected = static_cast<int>(r() % 4);
        o.ok = o.kind != Kind::compare_exchange || o.expected == s.value;
        if (o.ok) s.value = o.value;
        return o;
    }
};

// A queue or a deque for at most 8 values.
struct QueueSpec {
    enum class Kind : std::uint8_t {
        push,   // puts a value in at the back
        pop,    // takes the value at the front
        unpush  // takes the value at the back: what the owner of a WorkDeque calls pop
    };
    struct Operation {
        Kind kind = Kind::push;
        int value = 0;
        bool ok = true;  // false: "full" or "empty"
    };
    struct State {
        std::array<int, 8> values{};  // the values are at 0 ... size - 1, and the rest is 0
        std::uint32_t size = 0;
        bool operator==(const State&) const = default;
    };

    std::uint32_t capacity = 8;
    bool strict = true;  // false: the answers "full" and "empty" are always allowed

    [[nodiscard]] bool step(State& s, const Operation& o) const {
        if (!o.ok) return !strict || s.size == (o.kind == Kind::push ? capacity : 0);
        if (o.kind == Kind::push) {
            if (s.size == capacity) return false;
            s.values[s.size++] = o.value;
            return true;
        }
        if (s.size == 0 || s.values[o.kind == Kind::pop ? 0 : s.size - 1] != o.value) return false;
        take(s, o.kind);
        return true;
    }
    [[nodiscard]] std::uint64_t hash(const State& s) const {
        std::uint64_t h = s.size;
        for (std::uint32_t i = 0; i < s.size; ++i) h = (h ^ static_cast<std::uint32_t>(s.values[i])) * 0x9E3779B97F4A7C15ULL;
        return h;
    }

    [[nodiscard]] Operation random(State& s, std::mt19937_64& r) const {
        Operation o;
        o.kind = r() % 2 == 0 ? Kind::push : Kind::pop;
        o.ok = o.kind == Kind::push ? s.size < capacity : s.size > 0;
        if (o.kind == Kind::push) o.value = static_cast<int>(r() % 1000);
        else if (o.ok) o.value = s.values[0];
        if (o.ok && o.kind == Kind::push) s.values[s.size++] = o.value;
        else if (o.ok) take(s, o.kind);
        return o;
    }

private:
    static void take(State& s, Kind kind) {
        if (kind == Kind::pop) std::shift_left(s.values.begin(), s.values.end(), 1);
        s.values[--s.size] = 0;
    }
};

// A random history that is possible. Each operation has a moment in which it takes
// effect, and it is called a little earlier and returns a little later.
// `overlap` is 0 ... 100: how often a thread begins although others are not done.
template <class Spec>
[[nodiscard]] History<typename Spec::Operation> random_history(const Spec& spec, unsigned threads, std::size_t operations, unsigned overlap, std::uint64_t seed) {
    std::mt19937_64 r(seed);
    History<typename Spec::Operation> history(threads);
    typename Spec::State state{};
    std::vector<int> stage(threads, 0);  // 0: between two operations, 1: called, 2: it took effect
    std::uint64_t clock = 0;
    std::size_t called = 0, open = 0;
    while (called < operations || open > 0) {
        const std::size_t t = r() % threads;
        if (stage[t] == 0) {
            if (called == operations || (open > 0 && r() % 100 >= overlap)) continue;
            history[t].push_back({{}, ++clock, 0});
            ++called, ++open;
        } else if (stage[t] == 1) {
            history[t].back().what = spec.random(state, r);
        } else {
            history[t].back().done = ++clock;
            --open;
        }
        stage[t] = (stage[t] + 1) % 3;
    }
    return history;
}

}  // namespace w38
