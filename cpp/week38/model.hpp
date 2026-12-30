// Week 38: a small model checker for code with atomics, in the spirit of
// Relacy and Loom.
//
// It runs a scenario (two or three threads, a few operations) again and again,
// and each time it takes other decisions: which thread makes the next step, and
// which of the allowed values a load returns. If one execution breaks a rule, it
// stops and prints that execution.
//
//   model::Result r = model::check([](model::Run& run) {
//       auto& ring = run.share<SpscRing<Model, int>>(2);
//       run.thread("producer", [&] { ring.try_push(1); });
//       run.thread("consumer", [&] { if (auto v = ring.try_pop()) model::require(*v == 1, "a wrong value"); });
//   });
//
// What it finds: data races on Env::var, a use of memory after Env::destroy, a
// free while another thread may still use the memory, objects that are never
// freed, threads that wait forever, and every model::require that is false.
//
// The rules of the machine are those of C++, with two simplifications. The
// stores of one atomic take effect in the order in which they are executed.
// Thus it does not show load buffering (a load that reads a store of the
// future), and it does not show stores of two threads that take effect in
// another order than they were made. And a store arrives in the end: no thread
// reads the same old value more than two times. Last, it knows only the scenario
// that you give it: a bug that needs four operations stays hidden if you make three.
//
// A loop that waits for another thread must call Env::pause() in each round.
// Then the checker lets the thread sleep until a variable that the loop has read
// gets another value, and it can tell when everybody waits.
#pragma once
#include <array>
#include <atomic>
#include <concepts>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <functional>
#include <memory>
#include <source_location>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>

#include "env.hpp"

namespace w38 {

namespace model {

using Order = std::memory_order;
using Where = std::source_location;

// One place in the code whose memory order becomes weaker (weaken_each, below).
struct Weaken {
    std::string file;
    unsigned line = 0, column = 0;
    Order order = Order::relaxed;
};

struct Options {
    std::uint64_t executions = 100'000;  // stop after so many (0: never, until every execution is done)
    std::uint64_t random = 1'000;        // begin with so many random ones: they find most bugs quickly
    std::uint64_t seed = 1;
    int steps = 5'000;                   // an execution with more steps than this never ends
    bool nobody_waits = false;           // a thread that waits for another one is an error: for structures without locks
    const Weaken* weaken = nullptr;
};

struct Result {
    bool ok = true;                // no execution broke a rule
    bool complete = false;         // every execution of the scenario was done, so `ok` is a proof (for this scenario)
    std::uint64_t executions = 0;  // how many were done
    std::uint64_t found = 0;       // the number of the first one that broke a rule (0: none did)
    std::string what;              // the rule that was broken
    std::string trace;             // the execution that broke it, one step in each line
};

// One execution of a scenario.
class Run {
public:
    // Makes an object that the threads share. It lives until the execution ends.
    template <class T, class... Args>
    T& share(Args&&... args) {
        auto p = std::make_shared<T>(std::forward<Args>(args)...);
        shared_.push_back(p);
        return *p;
    }
    // Adds a thread (at most 4). It starts when the scenario function has returned.
    void thread(const char* name, std::function<void()> body) { threads_.emplace_back(name, std::move(body)); }
    // What to check when all threads are done. It sees everything that they did.
    void finally(std::function<void()> body) { finally_.push_back(std::move(body)); }

private:
    friend class Engine;
    std::vector<std::shared_ptr<void>> shared_;
    std::vector<std::pair<const char*, std::function<void()>>> threads_;
    std::vector<std::function<void()>> finally_;
};

using Scenario = std::function<void(Run&)>;

// Runs the scenario until a rule is broken, until all executions are done, or
// until options.executions. The scenario must do the same thing each time: no
// random numbers, no clocks, no global state that it changes.
Result check(const Scenario& scenario, const Options& options = {});

// Stops the execution with this text if `ok` is false.
void require(bool ok, const char* text, Where where = Where::current());

// The number of the current step: the clock of a recorded history (task 7).
std::uint64_t now(Where where = Where::current());

// Which memory orders does the code need? For each place in the code that uses
// an order stronger than relaxed, and for each weaker order: is there an
// execution of the scenario that goes wrong with it?
struct Need {
    Weaken weaken;
    Order was = Order::seq_cst;
    std::string operation;  // "load", "store", ...
    Result result;          // result.ok: the scenario does not notice the weaker order
};
std::vector<Need> weaken_each(const Scenario& scenario, const Options& options = {});

const char* name(Order order);

namespace detail {

enum class Show : std::uint8_t { number, signed_number, pointer, boolean, nothing };

template <class T>
inline constexpr bool fits = std::is_trivially_copyable_v<T> && sizeof(T) <= 8;

template <class T>
constexpr Show show() {
    if constexpr (!fits<T>) return Show::nothing;  // too large for a line of the trace
    else if constexpr (std::is_pointer_v<T>) return Show::pointer;
    else if constexpr (std::is_same_v<T, bool>) return Show::boolean;
    else if constexpr (std::is_signed_v<T>) return Show::signed_number;
    else return Show::number;
}

template <class T>
std::uint64_t to_bits(T value) {
    if constexpr (std::is_signed_v<T> && std::is_integral_v<T>) {
        return static_cast<std::uint64_t>(static_cast<std::int64_t>(value));
    } else {
        std::uint64_t bits = 0;
        std::memcpy(&bits, &value, sizeof value);
        return bits;
    }
}
template <class T>
T from_bits(std::uint64_t bits) {
    T value;
    std::memcpy(&value, &bits, sizeof value);  // little endian: the first bytes are the low ones
    return value;
}

// The operations of the checker (model.cpp). `id` is the number of the variable.
std::uint32_t new_variable(void* address, bool is_atomic, Show show, std::uint64_t value);
std::uint32_t at(const void* address, std::uint32_t id);  // the same number, if there really is a variable at this address
void set_name(std::uint32_t id, const char* name, std::size_t index);
std::uint64_t load(std::uint32_t id, Order order, Where where);
void store(std::uint32_t id, std::uint64_t value, Order order, Where where);
std::uint64_t begin_update(std::uint32_t id, Order order, Where where);  // the old value of a read-modify-write
void end_update(std::uint32_t id, std::uint64_t value);                  // its new value
bool compare_exchange(std::uint32_t id, std::uint64_t& expected, std::uint64_t desired, Order success, Order failure, Where where);
void wait(std::uint32_t id, std::uint64_t old, Order order, Where where);
void notify(std::uint32_t id, bool all, Where where);
void read(std::uint32_t id, std::uint64_t value, Where where);
void write(std::uint32_t id, std::uint64_t value, Where where);
void fence(Order order, Where where);
void pause(Where where);
void made(void* p, std::size_t size, void (*free)(void*));
void destroyed(void* p, Where where);

constexpr Order failure_order(Order order) {
    return order == Order::acq_rel ? Order::acquire : order == Order::release ? Order::relaxed : order;
}

constexpr int load_strength(Order order) {
    switch (order) {
        case Order::relaxed: return 0;
        case Order::consume: return 1;
        case Order::acquire: return 2;
        case Order::seq_cst: return 3;
        default: return 0;
    }
}

constexpr Order weaken_failure(Order failure, Order success) {
    const Order cap = failure_order(success);
    return load_strength(cap) < load_strength(failure) ? cap : failure;
}

}  // namespace detail
}  // namespace model

// The environment of the model checker. The functions have the names and the
// parameters of std::atomic; the last parameter is the line of the caller, for
// the trace. To end an execution that is stuck, the checker throws an exception
// out of a load, so do not write `noexcept` on functions that use Env.
struct Model {
    template <class T>
    class atomic {
        static_assert(model::detail::fits<T>);
        using Order = model::Order;
        using Where = model::Where;

    public:
        atomic(T value = T{}) : id_(model::detail::new_variable(this, true, model::detail::show<T>(), model::detail::to_bits(value))) {}
        atomic(const atomic&) = delete;
        atomic& operator=(const atomic&) = delete;

        T load(Order order = Order::seq_cst, Where where = Where::current()) const {
            return model::detail::from_bits<T>(model::detail::load(id(), order, where));
        }
        void store(T value, Order order = Order::seq_cst, Where where = Where::current()) {
            model::detail::store(id(), model::detail::to_bits(value), order, where);
        }
        T exchange(T value, Order order = Order::seq_cst, Where where = Where::current()) {
            return update([value](T) { return value; }, order, where);
        }
        bool compare_exchange_strong(T& expected, T desired, Order success, Order failure, Where where = Where::current()) {
            std::uint64_t bits = model::detail::to_bits(expected);
            const bool done = model::detail::compare_exchange(id(), bits, model::detail::to_bits(desired), success, failure, where);
            if (!done) expected = model::detail::from_bits<T>(bits);
            return done;
        }
        bool compare_exchange_strong(T& expected, T desired, Order order = Order::seq_cst, Where where = Where::current()) {
            return compare_exchange_strong(expected, desired, order, model::detail::failure_order(order), where);
        }
        // Here the weak form never fails without a reason. On ARM it can.
        bool compare_exchange_weak(T& expected, T desired, Order success, Order failure, Where where = Where::current()) {
            return compare_exchange_strong(expected, desired, success, failure, where);
        }
        bool compare_exchange_weak(T& expected, T desired, Order order = Order::seq_cst, Where where = Where::current()) {
            return compare_exchange_strong(expected, desired, order, model::detail::failure_order(order), where);
        }
        T fetch_add(T x, Order order = Order::seq_cst, Where where = Where::current()) requires std::integral<T> {
            return update([x](T v) { return static_cast<T>(v + x); }, order, where);
        }
        T fetch_sub(T x, Order order = Order::seq_cst, Where where = Where::current()) requires std::integral<T> {
            return update([x](T v) { return static_cast<T>(v - x); }, order, where);
        }
        T fetch_or(T x, Order order = Order::seq_cst, Where where = Where::current()) requires std::integral<T> {
            return update([x](T v) { return static_cast<T>(v | x); }, order, where);
        }
        T fetch_and(T x, Order order = Order::seq_cst, Where where = Where::current()) requires std::integral<T> {
            return update([x](T v) { return static_cast<T>(v & x); }, order, where);
        }
        void wait(T old, Order order = Order::seq_cst, Where where = Where::current()) const {
            model::detail::wait(id(), model::detail::to_bits(old), order, where);
        }
        void notify_one(Where where = Where::current()) { model::detail::notify(id(), false, where); }
        void notify_all(Where where = Where::current()) { model::detail::notify(id(), true, where); }

        void set_name(const char* text, std::size_t index) { model::detail::set_name(id(), text, index); }

    private:
        template <class F>
        T update(F f, Order order, Where where) {
            const T old = model::detail::from_bits<T>(model::detail::begin_update(id(), order, where));
            model::detail::end_update(id(), model::detail::to_bits(f(old)));
            return old;
        }
        std::uint32_t id() const { return model::detail::at(this, id_); }
        std::uint32_t id_;
    };

    template <class T>
    class var {
        using Where = model::Where;

    public:
        var() : var(T{}) {}
        explicit var(T value) : value_(std::move(value)), id_(model::detail::new_variable(this, false, shown(), bits())) {}
        var(const var&) = delete;
        var& operator=(const var&) = delete;

        T read(Where where = Where::current()) const {
            model::detail::read(id(), bits(), where);
            return value_;
        }
        void write(T value, Where where = Where::current()) {
            value_ = std::move(value);
            ++writes_;
            model::detail::write(id(), bits(), where);
        }
        void set_name(const char* text, std::size_t index) { model::detail::set_name(id(), text, index); }

    private:
        static constexpr model::detail::Show shown() { return model::detail::show<T>(); }
        std::uint64_t bits() const {  // something that changes when the value changes
            if constexpr (model::detail::fits<T>) return model::detail::to_bits(value_);
            else return writes_;
        }
        std::uint32_t id() const { return model::detail::at(this, id_); }
        T value_;
        std::uint64_t writes_ = 0;
        std::uint32_t id_;
    };

    static void pause(model::Where where = model::Where::current()) { model::detail::pause(where); }
    static void fence(std::memory_order order, model::Where where = model::Where::current()) { model::detail::fence(order, where); }

    template <class T, class... Args>
    static T* make(Args&&... args) {
        T* p = new T(std::forward<Args>(args)...);
        model::detail::made(p, sizeof(T), [](void* q) { delete static_cast<T*>(q); });
        return p;
    }
    // Nobody may touch *p from now on. The memory really goes back at the end of
    // the execution, so that the checker can tell who touches it too late.
    template <class T>
    static void destroy(T* p, model::Where where = model::Where::current()) {
        if (p != nullptr) model::detail::destroyed(p, where);
    }

    // The name of a variable in the traces, for example "tail" or "slots[2]".
    template <class X>
    static void name(X& x, const char* text, std::size_t index = SIZE_MAX) {
        x.set_name(text, index);
    }
};

}  // namespace w38
