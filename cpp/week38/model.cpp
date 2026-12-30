// Week 38: the engine of the model checker (given). model.hpp says what it does.
//
// The threads of a scenario are not threads of the operating system. They are
// fibers: each one has its own stack, and only one of them runs. Before each
// step on an atomic, the running fiber asks the engine who goes next. The
// engine writes down every decision. After an execution it goes back to the
// last decision that has another answer, takes that answer, and starts again
// from the beginning. When no decision is left, it has seen everything.
#include "model.hpp"

#include <setjmp.h>
#include <signal.h>
#include <sys/mman.h>
#include <ucontext.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <bit>
#include <cstdio>
#include <cstdlib>
#include <exception>
#include <format>
#include <limits>
#include <map>
#include <new>
#include <print>
#include <string_view>
#include <tuple>

#if defined(__has_feature)
#if __has_feature(address_sanitizer)
#define W38_ASAN 1
#endif
#if __has_feature(thread_sanitizer)
#define W38_TSAN 1
#endif
#endif
#if defined(__SANITIZE_ADDRESS__)
#define W38_ASAN 1
#endif
#if defined(__SANITIZE_THREAD__)
#define W38_TSAN 1
#endif
#if defined(W38_ASAN) || defined(W38_TSAN)
#include <sanitizer/common_interface_defs.h>
#endif
#ifdef W38_TSAN
#include <sanitizer/tsan_interface.h>
#endif

namespace w38::model {

const char* name(Order order) {
    switch (order) {
        case Order::relaxed: return "relaxed";
        case Order::consume: return "consume";
        case Order::acquire: return "acquire";
        case Order::release: return "release";
        case Order::acq_rel: return "acq_rel";
        case Order::seq_cst: return "seq_cst";
    }
    return "?";
}

namespace {

constexpr int max_threads = 4;       // thread 0 is the engine itself: it sets the scenario up and cleans up
constexpr std::uint32_t never = std::numeric_limits<std::uint32_t>::max();
constexpr std::uint32_t nothing = never;

struct Stop {};  // thrown into a thread that would wait forever

bool acquires(Order o) { return o == Order::acquire || o == Order::consume || o == Order::acq_rel || o == Order::seq_cst; }
bool releases(Order o) { return o == Order::release || o == Order::acq_rel || o == Order::seq_cst; }

// A vector clock: how many steps of each thread happened before.
struct Clock {
    std::array<std::uint32_t, max_threads + 1> t{};
    void join(const Clock& other) {
        for (std::size_t i = 0; i < t.size(); ++i) t[i] = std::max(t[i], other.t[i]);
    }
};

// ---------------------------------------------------------------- Fibers

class Fiber {
public:
    Fiber() = default;
    Fiber(const Fiber&) = delete;
    Fiber& operator=(const Fiber&) = delete;
    ~Fiber() {
#ifdef W38_TSAN
        if (stack_ != nullptr && tsan_ != nullptr) __tsan_destroy_fiber(tsan_);
#endif
        if (stack_ != nullptr) munmap(stack_, bytes);
    }

    // Prepares a stack on which `entry` starts at the first switch.
    void create(void (*entry)()) {
        void* p = mmap(nullptr, bytes, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (p == MAP_FAILED) throw std::bad_alloc();
        stack_ = static_cast<std::byte*>(p);
        const auto page = static_cast<std::size_t>(sysconf(_SC_PAGESIZE));
        if (mprotect(stack_, page, PROT_NONE) != 0) throw std::bad_alloc();  // a stack that is too deep stops here
        bottom_ = stack_ + page;
        size_ = bytes - page;
        getcontext(&context_);
        context_.uc_stack.ss_sp = bottom_;
        context_.uc_stack.ss_size = size_;
        context_.uc_link = nullptr;
        makecontext(&context_, entry, 0);
#ifdef W38_TSAN
        tsan_ = __tsan_create_fiber(0);
#endif
    }
    void adopt_current() {
#ifdef W38_TSAN
        tsan_ = __tsan_get_current_fiber();
#endif
    }

    // Stops this fiber and continues the other one.
    void switch_to(Fiber& other) {
#ifdef W38_TSAN
        __tsan_switch_to_fiber(other.tsan_, 0);
#endif
#ifdef W38_ASAN
        void* fake = nullptr;
        __sanitizer_start_switch_fiber(&fake, other.bottom_, other.size_);
#endif
        came_from = this;
        swapcontext(&context_, &other.context_);
#ifdef W38_ASAN
        arrive(fake);
#endif
    }
    // The first thing that a new fiber does.
    static void arrive([[maybe_unused]] void* fake) {
#ifdef W38_ASAN
        const void* bottom = nullptr;
        std::size_t size = 0;
        __sanitizer_finish_switch_fiber(fake, &bottom, &size);
        came_from->bottom_ = const_cast<std::byte*>(static_cast<const std::byte*>(bottom));  // the engine learns its own stack here
        came_from->size_ = size;
#endif
    }

private:
    static constexpr std::size_t bytes = std::size_t{1} << 18;
    static thread_local Fiber* came_from;
    ucontext_t context_{};
    std::byte* stack_ = nullptr;
    std::byte* bottom_ = nullptr;
    std::size_t size_ = 0;
#ifdef W38_TSAN
    void* tsan_ = nullptr;
#endif
};
thread_local Fiber* Fiber::came_from = nullptr;

// ---------------------------------------------------------------- State of an execution

enum class Kind : std::uint8_t { load, store, update, compare, wait, notify, fence, clock, read, write, pause, destroy };

// The next step of a thread, as far as the other threads care.
struct Next {
    Kind kind = Kind::pause;
    std::uint32_t variable = nothing;
    bool writes = false;
    bool seq_cst = false;
};

// Two steps that give the same result in both orders. Then one order is enough.
// Two seq_cst operations on different atomics are independent too: the engine
// executes them in some order, and that is their order. But a seq_cst fence
// looks at all atomics.
bool independent(const Next& a, const Next& b) {
    if (a.seq_cst && b.seq_cst && (a.kind == Kind::fence || b.kind == Kind::fence)) return false;
    if (a.kind == Kind::clock && b.kind == Kind::clock) return false;
    if (a.variable == nothing || a.variable != b.variable) return true;
    return !a.writes && !b.writes;
}

struct Store {
    std::uint64_t value = 0;
    Clock release;                   // what a thread learns when it acquires this store
    Clock seen;                      // for each thread, its time when it first saw this store
    std::uint32_t seq_cst = never;   // the step in which a seq_cst operation first wrote or read it
    std::array<std::uint8_t, max_threads + 1> old_reads{};  // how often each thread read it when it was already old
};

struct Variable {
    const char* name = nullptr;
    std::size_t index = SIZE_MAX;
    const std::byte* address = nullptr;
    detail::Show show = detail::Show::number;
    bool is_atomic = false;
    bool dead = false;
    int maker = 0;                   // the thread that made it, and when
    std::uint32_t made = 0;
    std::vector<Store> stores;       // of an atomic, in the order in which they take effect
    std::uint64_t value = 0;         // of a plain variable
    int writer = 0;                  // of a plain variable: the last write
    std::uint32_t written = 0;
    std::uint32_t write_step = nothing;
    Clock used;                      // for each thread, its last use
    std::array<std::uint32_t, max_threads + 1> used_step{};
};

struct Seen {  // a variable that a thread read, and the value that it got
    std::uint32_t variable;
    std::uint64_t value;
};

struct Thread {
    const char* name = "";
    Clock clock;                     // what happened before its next step
    Clock acquired;                  // what its relaxed loads saw: an acquire fence adds it to the clock
    Clock released;                  // its clock at its last release fence: its relaxed stores carry it
    Clock fenced;                    // what the seq_cst fences before its last seq_cst fence knew
    std::uint32_t last_fence = 0;    // the step of its last seq_cst fence
    Next next;
    bool finished = false;
    bool paused = false;
    std::uint32_t asleep = nothing;  // the atomic on which it sleeps
    int idle = 0;                    // rounds of a waiting loop in which nothing was new
    int alone = 0;                   // pauses since its last change of an atomic, if nobody may wait
    Where where;
    std::vector<Seen> watched;       // what it read since its last pause
};

struct Object {  // from Env::make
    std::byte* address = nullptr;
    std::size_t size = 0;
    void (*free)(void*) = nullptr;
    bool dead = false;
    std::uint32_t step = nothing;  // of its destroy
};

struct Step {
    Kind kind = Kind::load;
    int thread = 0;
    std::uint32_t variable = nothing;
    std::uint64_t value = 0, second = 0;
    Order order = Order::relaxed;
    bool flag = false;  // a load of an old value, a compare that was successful, a wait that sleeps
    Where where;
};

struct Decision {
    bool is_thread = false;
    std::uint8_t chosen = 0, options = 0;           // a value: which one, of how many
    unsigned enabled = 0, sleeping = 0, done = 0;   // a thread: sets of threads
};

struct Site {
    std::string file;
    unsigned line, column;
    Kind kind;
    bool operator<(const Site& o) const { return std::tie(file, line, column, kind) < std::tie(o.file, o.line, o.column, o.kind); }
};

}  // namespace

// ---------------------------------------------------------------- The engine

class Engine {
public:
    Engine(const Scenario& scenario, const Options& options) : scenario_(scenario), options_(options), random_(options.seed) {
        fibers_[0].adopt_current();
        catch_crashes();
    }
    ~Engine() {
#if !defined(W38_ASAN) && !defined(W38_TSAN)
        sigaction(SIGSEGV, &old_action_, nullptr);
#endif
    }
    Engine(const Engine&) = delete;
    Engine& operator=(const Engine&) = delete;

    Result run() {
        Result result;
        const std::uint64_t limit = options_.executions == 0 ? never : options_.executions;
        // Random executions first: they find most bugs quickly. If one goes wrong,
        // look a little longer for one that is easier to read: as long again as it
        // took to find it, and a thousand more.
        const auto random = [&](std::uint64_t count) {
            strategy_random_ = true;
            for (std::uint64_t i = 0; i < count; ++i) {
                if (!result.ok && result.executions >= 2 * result.found + 1'000) return;
                execute(result);
            }
        };
        random(std::min(options_.random, limit));
        if (!result.ok) return result;

        // Then every execution, one after the other.
        strategy_random_ = false;
        path_.clear();
        const std::uint64_t half = limit == never ? never : result.executions + (limit - result.executions) / 2;
        while (result.executions < half) {
            execute(result);
            if (!result.ok) return result;
            if (!next_path()) {
                result.complete = true;
                return result;
            }
        }
        random(limit - std::min(limit, result.executions));  // too many of them: random ones again
        return result;
    }

    std::map<Site, Order> sites;  // where the code uses an order stronger than relaxed

    // -------------------------------------------------------- Steps of the scenario

    std::uint32_t new_variable(void* address, bool is_atomic, detail::Show show, std::uint64_t value) {
        if (used_variables_ == variables_.size()) variables_.emplace_back();
        const auto id = static_cast<std::uint32_t>(used_variables_++);
        Variable& v = variables_[id];
        Thread& me = tick();
        v.name = nullptr;
        v.index = SIZE_MAX;
        v.address = static_cast<const std::byte*>(address);
        v.show = show;
        v.is_atomic = is_atomic;
        v.dead = false;
        v.maker = v.writer = running_;
        v.made = v.written = me.clock.t[now_running()];
        v.write_step = nothing;
        v.value = value;
        v.used = Clock{};
        v.used_step.fill(nothing);
        v.stores.clear();
        if (is_atomic) v.stores.push_back(new_store(value, Clock{}));
        return id;
    }

    // With a pointer that is wrong, or with an index that is too large, a thread can
    // come to memory where no variable is.
    std::uint32_t at(const void* address, std::uint32_t id) {
        if (id < used_variables_ && variables_[id].address == address) return id;
        if (running_ == 0 && !ending_) {
            std::println(stderr, "model::check: the setup of the scenario uses memory that is not a variable");
            std::abort();
        }
        fail(std::format("{} uses memory that is not a variable: is an index too large, or a pointer wrong?", thread_name(running_)), Where::current());
        if (!destroying_ && std::uncaught_exceptions() == 0) throw Stop{};
        leave();
    }

    void set_name(std::uint32_t id, const char* text, std::size_t index) {
        variables_[id].name = text;
        variables_[id].index = index;
    }

    std::uint64_t load(std::uint32_t id, Order order, Where where) {
        order = weakened(order, where, Kind::load);
        reach({Kind::load, id, false, order == Order::seq_cst}, where);
        Thread& me = tick();
        Variable& v = use(id, where);
        const std::size_t first = oldest_visible(v, me, order == Order::seq_cst);
        const std::size_t at = v.stores.size() - 1 - choose(v.stores.size() - first);  // the newest one first
        if (at + 1 < v.stores.size()) ++v.stores[at].old_reads[now_running()];
        me.watched.push_back({id, v.stores[at].value});
        note({Kind::load, running_, id, v.stores[at].value, 0, order, at + 1 < v.stores.size(), where});
        return see(v.stores[at], me, order);
    }

    void store(std::uint32_t id, std::uint64_t value, Order order, Where where) {
        order = weakened(order, where, Kind::store);
        reach({Kind::store, id, true, order == Order::seq_cst}, where);
        Thread& me = tick();
        Variable& v = use(id, where);
        if (value != v.stores.back().value) me.alone = 0;
        Store s = new_store(value, releases(order) ? me.clock : me.released);
        if (order == Order::seq_cst) s.seq_cst = step_;
        v.stores.push_back(s);
        note({Kind::store, running_, id, value, 0, order, false, where});
    }

    std::uint64_t begin_update(std::uint32_t id, Order order, Where where) {
        order = weakened(order, where, Kind::update);
        reach({Kind::update, id, true, order == Order::seq_cst}, where);
        Thread& me = tick();
        Variable& v = use(id, where);
        update_order_ = order;
        me.watched.push_back({id, v.stores.back().value});
        note({Kind::update, running_, id, v.stores.back().value, 0, order, false, where});
        return see(v.stores.back(), me, order);  // a read-modify-write always takes the newest value
    }
    void end_update(std::uint32_t id, std::uint64_t value) {
        push_update(variables_[id], value, update_order_);
        if (!trace_.empty()) trace_.back().second = value;
    }

    bool compare_exchange(std::uint32_t id, std::uint64_t& expected, std::uint64_t desired, Order success, Order failure, Where where) {
        if (success != Order::relaxed) {
            const Order next = weakened(success, where, Kind::compare);
            if (next != success) {
                success = next;
                failure = detail::weaken_failure(failure, success);
            }
        } else if (failure != Order::relaxed) {
            failure = weakened(failure, where, Kind::load);
        }
        reach({Kind::compare, id, true, success == Order::seq_cst || failure == Order::seq_cst}, where);
        Thread& me = tick();
        Variable& v = use(id, where);
        // It is successful if the newest value is the expected one. A failure is only
        // a load, so it may see any visible value that is not the expected one.
        std::array<std::uint32_t, 16> options{};
        std::size_t count = 0;
        const std::size_t last = v.stores.size() - 1;
        const std::size_t first = oldest_visible(v, me, failure == Order::seq_cst);
        options[count++] = static_cast<std::uint32_t>(last);
        for (std::size_t i = last; i-- > first && count < options.size();)
            if (v.stores[i].value != expected) options[count++] = static_cast<std::uint32_t>(i);
        const std::size_t at = options[choose(count)];
        Store& s = v.stores[at];
        if (at != last) ++s.old_reads[now_running()];
        const std::uint64_t value = s.value;
        const bool done = at == last && value == expected;
        me.watched.push_back({id, value});
        note({Kind::compare, running_, id, value, done ? desired : expected, done ? success : failure, done, where});
        see(s, me, done ? success : failure);
        if (done) push_update(v, desired, success);
        else expected = value;
        return done;
    }

    void wait(std::uint32_t id, std::uint64_t old, Order order, Where where) {
        for (;;) {
            reach({Kind::wait, id, false, order == Order::seq_cst}, where);
            Thread& me = tick();
            Variable& v = use(id, where);
            const bool same = v.stores.back().value == old;  // the kernel looks at the memory itself, so it never sees an old value
            note({Kind::wait, running_, id, v.stores.back().value, 0, order, same, where});
            see(v.stores.back(), me, order);
            if (!same) return;
            if (draining_) {
                drain(Kind::wait, true);
                return;
            }
            if (running_ == 0) return;
            me.asleep = id;
            me.where = where;
            hand_over();
            if (draining_) {
                me.asleep = nothing;
                return;
            }
        }
    }
    void notify(std::uint32_t id, bool all, Where where) {
        reach({Kind::notify, id, true, false}, where);
        tick();
        use(id, where);
        note({Kind::notify, running_, id, 0, 0, Order::relaxed, all, where});
        std::array<int, max_threads> sleepers{};
        std::size_t count = 0;
        for (int t = 1; t <= thread_count_; ++t)
            if (threads_[index(t)].asleep == id) sleepers[count++] = t;
        if (count == 0) return;
        if (all) {
            for (std::size_t i = 0; i < count; ++i) threads_[index(sleepers[i])].asleep = nothing;
        } else {
            threads_[index(sleepers[choose(count)])].asleep = nothing;
        }
    }

    void fence(Order order, Where where) {
        order = weakened(order, where, Kind::fence);
        if (order == Order::relaxed) return;
        if (order == Order::seq_cst) reach({Kind::fence, nothing, false, true}, where);
        Thread& me = tick();
        note({Kind::fence, running_, nothing, 0, 0, order, false, where});
        if (acquires(order)) me.clock.join(me.acquired);
        if (order == Order::seq_cst) {  // the fences have one order, and each one knows what was before the earlier ones
            me.fenced.join(fences_);
            fences_.join(me.clock);
            fences_.join(me.fenced);
            me.last_fence = step_;
        }
        if (releases(order)) me.released = me.clock;
    }

    void read(std::uint32_t id, std::uint64_t value, Where where) {
        Thread& me = tick();
        Variable& v = use(id, where);
        me.watched.push_back({id, value});
        note({Kind::read, running_, id, value, 0, Order::relaxed, false, where});
        if (v.writer != running_ && v.written > me.clock.t[index(v.writer)]) race(v, v.writer, v.write_step, "writes", "reads", where);
    }
    void write(std::uint32_t id, std::uint64_t value, Where where) {
        const Clock before = variables_[id].used;
        Thread& me = tick();
        Variable& v = use(id, where);
        note({Kind::write, running_, id, value, 0, Order::relaxed, false, where});
        if (v.writer != running_ && v.written > me.clock.t[index(v.writer)]) race(v, v.writer, v.write_step, "writes", "writes", where);
        for (int t = 0; t <= thread_count_; ++t)
            if (t != running_ && before.t[index(t)] > me.clock.t[index(t)]) race(v, t, v.used_step[index(t)], "reads", "writes", where);
        v.value = value;
        v.writer = running_;
        v.written = me.clock.t[now_running()];
        v.write_step = static_cast<std::uint32_t>(trace_.size() - 1);
    }

    // The thread waits for somebody. If every variable that it read since its last
    // pause still has the value that it read, another round of its loop would do
    // the same. So it sleeps until one of them gets another value.
    void pause(Where where) {
        if (running_ == 0) return;
        if (draining_) {
            drain(Kind::pause, true);
            return;
        }
        Thread& me = threads_[now_running()];
        note({Kind::pause, running_, nothing, 0, 0, Order::relaxed, false, where});
        for (const Seen& s : me.watched) {
            Variable& v = variables_[s.variable];
            if (!v.is_atomic) continue;
            std::uint32_t& seen = v.stores.back().seen.t[now_running()];
            seen = std::min(seen, me.clock.t[now_running()]);  // a store arrives some day: after a pause, an old value is over
        }
        if (options_.nobody_waits) {
            // The other threads may have lost their cores. If this one still finds nothing
            // new after some rounds, and has changed nothing, then it needs them. (A loop
            // that tries a compare-exchange again needs only one more round.)
            if (has_news(me)) me.alone = 0;
            else if (++me.alone > 3) fail(std::format("{} waits for another thread in {}, and that one may have lost its core", thread_name(running_), location(where)), where);
        } else if (!has_news(me)) {
            me.paused = true;
            me.where = where;
            me.next = {Kind::pause, nothing, false, false};
            if (starting_) switch_to(0);
            hand_over();
            me.paused = false;
        }
        if (has_news(me)) me.idle = 0;
        me.watched.clear();
        if (++step_ > static_cast<std::uint32_t>(options_.steps)) endless();
    }

    void made(void* p, std::size_t size, void (*free)(void*)) {
        objects_.push_back({static_cast<std::byte*>(p), size, free, false, nothing});
    }
    void destroyed(void* p, Where where) {
        Thread& me = tick();
        const auto o = std::ranges::find(objects_, p, [](const Object& x) { return static_cast<void*>(x.address); });
        if (o == objects_.end()) {
            fail("Env::destroy of memory that is not from Env::make", where);
            return;
        }
        note({Kind::destroy, running_, nothing, detail::to_bits(p), 0, Order::relaxed, false, where});
        if (o->dead) {
            fail(std::format("{} is freed two times", object_name(*o)), where);
            return;
        }
        o->dead = true;
        o->step = static_cast<std::uint32_t>(trace_.size() - 1);
        for (std::size_t id = 0; id < used_variables_; ++id) {
            Variable& v = variables_[id];
            if (v.address < o->address || v.address >= o->address + o->size) continue;
            for (int t = 0; t <= thread_count_; ++t) {
                if (t != running_ && v.used.t[index(t)] > me.clock.t[index(t)]) {
                    fail(std::format("{} frees {}, but nothing says that {} is done with it (it uses {} {})", thread_name(running_),
                                     object_name(*o), thread_name(t), variable_name(v), place(v.used_step[index(t)])),
                         where);
                    return;
                }
            }
            v.dead = true;
        }
    }

    std::uint64_t clock(Where where) {
        reach({Kind::clock, nothing, false, false}, where);
        return ++marks_;
    }

    void fail(std::string what, Where) {
        if (draining_) return;
        failed_ = true;
        draining_ = true;
        what_ = std::move(what);
        failed_steps_ = trace_.size();
    }

    static thread_local Engine* current;

private:
    static constexpr std::size_t index(int t) { return static_cast<std::size_t>(t); }
    std::size_t now_running() const { return index(running_); }

    // -------------------------------------------------------- One execution

    void execute(Result& result) {
        used_variables_ = 0;
        objects_.clear();
        trace_.clear();
        fences_ = Clock{};
        step_ = 0;
        marks_ = 0;
        depth_ = 0;
        sleeping_ = 0;
        switches_ = 0;
        drained_ = 0;
        failed_ = draining_ = redundant_ = false;
        if (strategy_random_) {
            constexpr std::array<std::uint64_t, 4> stay = {1, 4, 8, 14};  // of 16: how often the same thread goes on
            stay_ = stay[random() % stay.size()];
        }
        for (Thread& t : threads_) {
            t.clock = t.acquired = t.released = t.fenced = Clock{};
            t.last_fence = 0;
            t.finished = t.paused = false;
            t.asleep = nothing;
            t.idle = t.alone = 0;
            t.watched.clear();
            t.next = {};
        }
        threads_[0].name = "the setup";

        Engine* const outer = std::exchange(current, this);
        {
            Run run;
            running_ = 0;
            starting_ = true;
            thread_count_ = 0;
            scenario_(run);
            if (run.threads_.size() > static_cast<std::size_t>(max_threads)) {
                std::println(stderr, "model::check: a scenario has at most {} threads", max_threads);
                std::abort();
            }
            run_ = &run;
            thread_count_ = static_cast<int>(run.threads_.size());
            for (int t = 1; t <= thread_count_; ++t) {
                threads_[index(t)].name = run.threads_[index(t - 1)].first;
                threads_[index(t)].clock = threads_[0].clock;  // the setup happens before each thread
                if (!created_[index(t)]) {
                    created_[index(t)] = true;
                    fibers_[index(t)].create([] { current->fiber_main(); });
                }
            }
            // Bring each thread to its first step. Then the engine decides.
            for (int t = 1; t <= thread_count_ && !draining_; ++t) switch_to(t);
            for (int t = 1; t <= thread_count_ && draining_; ++t)  // a thread failed before its first step: end the others
                while (!threads_[index(t)].finished) switch_to(t);
            starting_ = false;
            if (!draining_) hand_over();

            // The end: what the scenario wants to check, and the destructors of the
            // structures. A broken structure can make them crash or run forever.
            for (int t = 1; t <= thread_count_; ++t) threads_[0].clock.join(threads_[index(t)].clock);
            ending_ = true;
            crash_caught_.store(0, std::memory_order_relaxed);
            if (sigsetjmp(escape_[0], 0) == 0) finish(run);
            else record_crash();
            destroying_ = true;
            while (!run.shared_.empty()) {
                // Pop ownership out of run.shared_ before invoking the destructor so a
                // SIGSEGV inside one destructor never leaves remaining entries torn down
                // outside sigsetjmp (or double-destroyed by ~Run()).
                auto item = std::move(run.shared_.back());
                run.shared_.pop_back();
                crash_caught_.store(0, std::memory_order_relaxed);
                if (sigsetjmp(escape_[0], 0) == 0) item.reset();
                else record_crash();
            }
            destroying_ = false;
            ending_ = false;
            if (!draining_) {
                const auto leaked = std::ranges::count(objects_, false, &Object::dead);
                if (leaked > 0) fail(std::format("a leak: {} of the {} objects from Env::make are never freed", leaked, objects_.size()), Where::current());
            }
            run_ = nullptr;
        }
        if (!redundant_) ++result.executions;
        if (failed_ && !redundant_) {
            if (result.ok) result.found = result.executions;
            report(result);
        }
        for (const Object& o : objects_) o.free(o.address);
        current = outer;
    }

    void finish(const Run& run) {
        if (draining_) return;
        try {
            for (const auto& f : run.finally_) f();
        } catch (const Stop&) {
        } catch (const std::exception& e) {
            fail(std::format("at the end: {}", e.what()), Where::current());
        }
    }

    void record_crash() {
        if (crash_caught_.load(std::memory_order_relaxed) == 0) return;
        const int crashed = crash_thread_.load(std::memory_order_relaxed);
        const auto* addr = reinterpret_cast<const void*>(crash_address_.load(std::memory_order_relaxed));
        crash_caught_.store(0, std::memory_order_relaxed);
        fail(std::format("{} uses memory at the address {}: does it follow a null pointer?", thread_name(crashed), addr), Where::current());
    }

    // The running thread cannot go on: it leaves its function at once.
    [[noreturn]] void leave() { siglongjmp(escape_[now_running()], 1); }

    void fiber_main() {
        Fiber::arrive(nullptr);
        for (;;) {
            const int me = running_;
            try {
                crash_caught_.store(0, std::memory_order_relaxed);
                if (sigsetjmp(escape_[index(me)], 0) == 0) {
                    run_->threads_[index(me - 1)].second();
                } else {
                    record_crash();
                }
            } catch (const Stop&) {
            } catch (const std::exception& e) {
                fail(std::format("an exception leaves {}: {}", thread_name(me), e.what()), Where::current());
            } catch (...) {
                fail(std::format("an exception leaves {}", thread_name(me)), Where::current());
            }
            threads_[index(me)].finished = true;
            if (starting_) switch_to(0);
            else hand_over();
            // Here the next execution begins.
        }
    }

    // A thread that follows a null pointer. A bug in lock-free code often looks like
    // that, so it must not stop the program: the handler records only signal-safe
    // scalar fields (zero allocations or container mutations), jumps back to the
    // fiber entry point, and formats the diagnostic outside signal context. The
    // sanitizers have their own handlers and stop the program: then we only print
    // the execution.
    void catch_crashes() {
#if defined(W38_ASAN) || defined(W38_TSAN)
        __sanitizer_set_death_callback([] {
            if (current == nullptr || current->running_ == 0) return;
            Result r;
            current->fail("the program stops here", Where::current());
            current->report(r);
            std::println(stderr, "The model checker was in this execution:\n{}", r.trace);
        });
#else
        struct sigaction action = {};
        action.sa_flags = SA_SIGINFO | SA_NODEFER;
        action.sa_sigaction = [](int, siginfo_t* info, void*) {
            if (current == nullptr || (current->running_ == 0 && !current->ending_)) {  // not in a scenario: crash as usual
                struct sigaction dfl = {};
                dfl.sa_handler = SIG_DFL;
                sigaction(SIGSEGV, &dfl, nullptr);
                return;
            }
            current->crash_thread_.store(current->running_, std::memory_order_relaxed);
            current->crash_address_.store(info != nullptr ? reinterpret_cast<std::uintptr_t>(info->si_addr) : 0, std::memory_order_relaxed);
            current->crash_caught_.store(1, std::memory_order_relaxed);
            siglongjmp(current->escape_[static_cast<std::size_t>(current->running_)], 1);
        };
        sigaction(SIGSEGV, &action, &old_action_);
#endif
    }

    void switch_to(int t) {
        const int from = running_;
        if (from == t) return;
        running_ = t;
        fibers_[index(from)].switch_to(fibers_[index(t)]);
    }

    // -------------------------------------------------------- Who goes next?

    // The running thread wants to make a step. Other threads may go first.
    void reach(const Next& next, Where where) {
        if (running_ == 0) {
            ++step_;
            return;
        }
        if (draining_) {
            drain(next.kind, false);
            return;
        }
        threads_[now_running()].next = next;
        threads_[now_running()].where = where;
        if (starting_) switch_to(0);
        else hand_over();
        if (++step_ > static_cast<std::uint32_t>(options_.steps)) endless();
    }

    void endless() {
        fail(std::format("{} steps, and no end: is there a loop that waits without Env::pause()?", options_.steps), Where::current());
    }

    bool can_run(const Thread& t) const {
        if (t.finished || t.asleep != nothing) return false;
        return !t.paused || has_news(t);
    }
    bool has_news(const Thread& t) const {
        return std::ranges::any_of(t.watched, [&](const Seen& s) {
            const Variable& v = variables_[s.variable];
            return (v.is_atomic ? v.stores.back().value : v.value) != s.value;
        });
    }

    void hand_over() {
        if (draining_) {  // the execution is over: let the others run to their end
            for (int i = 1; i <= thread_count_; ++i) {
                const int t = (running_ + i - 1) % thread_count_ + 1;
                if (t != running_ && !threads_[index(t)].finished) {
                    switch_to(t);
                    return;
                }
            }
            if (running_ != 0 && threads_[now_running()].finished) switch_to(0);
            return;
        }
        unsigned enabled = 0;
        bool unfinished = false;
        for (int t = 1; t <= thread_count_; ++t) {
            const Thread& th = threads_[index(t)];
            unfinished = unfinished || !th.finished;
            if (can_run(th)) enabled |= 1u << t;
        }
        if (!unfinished) {
            switch_to(0);
            return;
        }
        const bool all_wait = enabled == 0;
        if (all_wait) {
            // A loop with more than one kind of round (first this queue, then that
            // one) may still find something, so each thread gets a few rounds more.
            for (int t = 1; t <= thread_count_; ++t) {
                const Thread& th = threads_[index(t)];
                if (!th.finished && th.paused && th.idle < 4) enabled |= 1u << t;
            }
        }
        if (enabled == 0) {
            std::string waiting;
            for (int t = 1; t <= thread_count_; ++t) {
                const Thread& th = threads_[index(t)];
                if (th.finished) continue;
                waiting += std::format("{}{} {} in {}", waiting.empty() ? "" : ", and ", thread_name(t), th.asleep != nothing ? "sleeps" : "waits",
                                       location(th.where));
            }
            fail("nobody can go on: " + waiting, Where::current());
            for (Thread& th : threads_) th.asleep = nothing;
            hand_over();
            return;
        }
        const int t = strategy_random_ ? random_thread(enabled) : next_thread(enabled);
        if (draining_) {
            hand_over();
            return;
        }
        if (all_wait) ++threads_[index(t)].idle;
        if (t != running_) ++switches_;
        switch_to(t);
    }

    // After a failure, the threads run to their end without any checks. If one of
    // them would wait forever, an exception takes it out of its loop. It comes out
    // of a load or a pause: a destructor may well have a store or a fetch_sub, and
    // an exception there ends the program.
    void drain(Kind kind, bool waits) {
        const bool can_throw = kind == Kind::load || kind == Kind::compare || kind == Kind::wait || kind == Kind::pause;
        if (++drained_ > 2'000 && can_throw && running_ != 0 && std::uncaught_exceptions() == 0) throw Stop{};
        if (waits && running_ != 0) {
            if (starting_) throw Stop{};
            hand_over();
        }
    }

    int random_thread(unsigned enabled) {
        if (running_ != 0 && (enabled >> running_ & 1u) != 0 && random() % 16 < stay_) return running_;
        std::uint64_t pick = random() % static_cast<unsigned>(std::popcount(enabled));
        for (int t = 1;; ++t)
            if ((enabled >> t & 1u) != 0 && pick-- == 0) return t;
    }

    // Depth-first search with sleep sets (Godefroid, 1996): after all executions
    // that begin with a step of thread A, those that begin with a step of B need
    // not try A until a step comes that depends on the step of A.
    int next_thread(unsigned enabled) {
        if (depth_ == path_.size()) {
            const unsigned open = enabled & ~sleeping_;
            if (open == 0) {
                redundant_ = draining_ = true;
                return 0;
            }
            Decision d;
            d.is_thread = true;
            d.enabled = enabled;
            d.sleeping = sleeping_;
            d.chosen = static_cast<std::uint8_t>(running_ != 0 && (open >> running_ & 1u) != 0 ? running_ : std::countr_zero(open));
            path_.push_back(d);
        }
        const Decision& d = path_[depth_++];
        if (!d.is_thread || d.enabled != enabled) unstable();
        const unsigned others = (d.sleeping | d.done) & ~(1u << d.chosen);
        sleeping_ = 0;
        for (int t = 1; t <= thread_count_; ++t)
            if ((others >> t & 1u) != 0 && independent(threads_[index(t)].next, threads_[d.chosen].next)) sleeping_ |= 1u << t;
        return d.chosen;
    }

    // One of `count` values, 0 ... count - 1.
    std::size_t choose(std::size_t count) {
        if (count <= 1 || draining_ || running_ == 0) return 0;
        if (strategy_random_) return random() % 2 == 0 ? 0 : random() % count;
        if (depth_ == path_.size()) {
            Decision d;
            d.options = static_cast<std::uint8_t>(std::min<std::size_t>(count, 255));
            path_.push_back(d);
        }
        const Decision& d = path_[depth_++];
        if (d.is_thread || d.options != count) unstable();
        return d.chosen;
    }

    // Goes back to the last decision with another answer. False: there is none.
    bool next_path() {
        while (!path_.empty()) {
            Decision& d = path_.back();
            if (d.is_thread) {
                d.done |= 1u << d.chosen;
                const unsigned open = d.enabled & ~d.sleeping & ~d.done;
                if (open != 0) {
                    d.chosen = static_cast<std::uint8_t>(std::countr_zero(open));
                    return true;
                }
            } else if (d.chosen + 1 < d.options) {
                ++d.chosen;
                return true;
            }
            path_.pop_back();
        }
        return false;
    }

    [[noreturn]] static void unstable() {
        std::println(stderr, "model::check: the scenario does not do the same thing each time (a random number, a clock, or state that stays?)");
        std::abort();
    }

    // -------------------------------------------------------- The rules of the memory

    Thread& tick() {
        Thread& me = threads_[now_running()];
        if (++me.clock.t[now_running()] > 1'000'000) {  // a walk along a list that has become a circle, for example
            fail(std::format("a million steps of {}, and no end", thread_name(running_)), Where::current());
            if (running_ != 0 || ending_) {
                if (!destroying_ && std::uncaught_exceptions() == 0) throw Stop{};
                leave();
            }
        }
        return me;
    }

    Store new_store(std::uint64_t value, const Clock& release) {
        Store s;
        s.value = value;
        s.release = release;
        s.seen.t.fill(never);
        s.seen.t[now_running()] = threads_[now_running()].clock.t[now_running()];
        return s;
    }

    // A read-modify-write goes directly after the value that it read. It carries
    // on what that store released (a "release sequence").
    void push_update(Variable& v, std::uint64_t value, Order order) {
        Thread& me = threads_[now_running()];
        if (value != v.stores.back().value) me.alone = 0;
        Store s = new_store(value, releases(order) ? me.clock : me.released);
        s.release.join(v.stores.back().release);
        if (order == Order::seq_cst) s.seq_cst = step_;
        v.stores.push_back(s);
    }

    // The first store that thread `me` may still read. It may not read a store if
    // it knows a newer one: it saw it itself, or somebody saw it before the last
    // thing that `me` learned.
    std::size_t oldest_visible(const Variable& v, const Thread& me, bool seq_cst) const {
        for (std::size_t i = v.stores.size() - 1; i > 0; --i) {
            const Store& s = v.stores[i];
            // A store arrives in the end: nobody reads the same old value more than twice.
            if (v.stores[i - 1].old_reads[now_running()] >= 2) return i;
            if (s.seq_cst != never && (seq_cst || s.seq_cst < me.last_fence)) return i;
            for (int t = 0; t <= thread_count_; ++t) {
                const std::uint32_t seen = s.seen.t[index(t)];
                if (seen <= me.clock.t[index(t)] || seen <= me.fenced.t[index(t)] || (seq_cst && seen <= fences_.t[index(t)])) return i;
            }
        }
        return 0;
    }

    std::uint64_t see(Store& s, Thread& me, Order order) {
        std::uint32_t& seen = s.seen.t[now_running()];
        seen = std::min(seen, me.clock.t[now_running()]);
        if (order == Order::seq_cst) s.seq_cst = std::min(s.seq_cst, step_);
        if (acquires(order)) me.clock.join(s.release);
        else me.acquired.join(s.release);
        return s.value;
    }

    Variable& use(std::uint32_t id, Where where) {
        Variable& v = variables_[id];
        const Thread& me = threads_[now_running()];
        const auto here = static_cast<std::uint32_t>(trace_.size());
        if (v.dead) {
            const auto o = std::ranges::find_if(objects_, [&](const Object& x) { return v.address >= x.address && v.address < x.address + x.size; });
            trace_.push_back({Kind::read, running_, id, 0, 0, Order::relaxed, false, where});
            fail(std::format("{} uses {} after it was freed ({})", thread_name(running_), variable_name(v),
                             o != objects_.end() ? place(o->step) : std::string("?")),
                 where);
        } else if (v.maker != running_ && v.made > me.clock.t[index(v.maker)]) {
            trace_.push_back({Kind::read, running_, id, 0, 0, Order::relaxed, false, where});
            fail(std::format("{} uses {}, but nothing says that its constructor is done", thread_name(running_), variable_name(v)), where);
        }
        v.used.t[now_running()] = me.clock.t[now_running()];
        v.used_step[now_running()] = here;
        return v;
    }

    void race(const Variable& v, int other, std::uint32_t step, const char* theirs, const char* mine, Where where) {
        fail(std::format("a data race: {} {} {} {}, {} {} it {}, and nothing puts the two in an order", thread_name(other), theirs, variable_name(v),
                         place(step), thread_name(running_), mine, location(where)),
             where);
    }

    Order weakened(Order order, Where where, Kind kind) {
        if (order != Order::relaxed && options_.weaken == nullptr && collect) sites.try_emplace({where.file_name(), where.line(), where.column(), kind}, order);
        const Weaken* w = options_.weaken;
        if (w == nullptr || where.line() != w->line || where.column() != w->column || w->file != where.file_name()) return order;
        return w->order;
    }

    std::uint64_t random() {
        random_ += 0x9E3779B97F4A7C15ULL;
        std::uint64_t x = random_;
        x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
        x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
        return x ^ (x >> 31);
    }

    // -------------------------------------------------------- The trace

    void note(const Step& s) {
        if (trace_.size() < 100'000) trace_.push_back(s);
    }

    std::string thread_name(int t) const { return t == 0 ? "the setup" : threads_[index(t)].name; }

    static std::string location(Where where) {
        std::string_view file = where.file_name();
        file.remove_prefix(file.find_last_of('/') + 1);
        return std::format("{}:{}", file, where.line());
    }
    std::string place(std::uint32_t step) const { return step < trace_.size() ? "in " + location(trace_[step].where) : std::string("in the setup"); }

    std::string object_name(const Object& o) const { return std::format("object {}", &o - objects_.data() + 1); }

    std::string variable_name(const Variable& v) const {
        std::string s;
        for (const Object& o : objects_)
            if (v.address >= o.address && v.address < o.address + o.size) s = object_name(o) + ".";
        if (v.name == nullptr) return s + std::format("{} {}", v.is_atomic ? "atomic" : "variable", &v - variables_.data() + 1);
        s += v.name;
        if (v.index != SIZE_MAX) s += std::format("[{}]", v.index);
        return s;
    }

    std::string show(std::uint64_t bits, detail::Show kind) const {
        switch (kind) {
            case detail::Show::pointer: {
                if (bits == 0) return "null";
                for (const Object& o : objects_)
                    if (detail::to_bits(o.address) == bits) return object_name(o);
                return "a pointer";
            }
            case detail::Show::boolean: return (bits & 1) != 0 ? "true" : "false";
            case detail::Show::signed_number: return std::format("{}", static_cast<std::int64_t>(bits));
            case detail::Show::nothing: return "...";
            case detail::Show::number: break;
        }
        return std::format("{}", bits);
    }

    std::string describe(const Step& s) const {
        const std::string v = s.variable == nothing ? "" : variable_name(variables_[s.variable]);
        const auto value = [&](std::uint64_t bits) { return show(bits, variables_[s.variable].show); };
        switch (s.kind) {
            case Kind::load: return std::format("read {} = {} ({}){}", v, value(s.value), name(s.order), s.flag ? ", an old value" : "");
            case Kind::store: return std::format("write {} = {} ({})", v, value(s.value), name(s.order));
            case Kind::update: return std::format("change {} from {} to {} ({})", v, value(s.value), value(s.second), name(s.order));
            case Kind::compare:
                if (s.flag) return std::format("change {} from {} to {} ({})", v, value(s.value), value(s.second), name(s.order));
                return std::format("read {} = {}, not {} ({})", v, value(s.value), value(s.second), name(s.order));
            case Kind::wait: return std::format("{} {} = {}", s.flag ? "sleep: " : "go on: ", v, value(s.value));
            case Kind::notify: return std::format("wake {} on {}", s.flag ? "all" : "one", v);
            case Kind::fence: return std::format("fence ({})", name(s.order));
            case Kind::read: return std::format("read {} = {}", v, value(s.value));
            case Kind::write: return std::format("write {} = {}", v, value(s.value));
            case Kind::pause: return "pause";
            case Kind::destroy: return std::format("free {}", show(s.value, detail::Show::pointer));
            case Kind::clock: return "look at the clock";
        }
        return "";
    }

    // The execution as a table: one column for each thread.
    void report(Result& result) {
        const std::size_t cost = switches_ * 1000 + failed_steps_;
        if (!result.ok && cost >= best_) return;  // we have one that is easier to read
        best_ = cost;
        result.ok = false;
        result.what = what_;
        std::vector<std::string> texts;
        std::vector<std::size_t> width(index(thread_count_) + 1, 0);
        for (int t = 1; t <= thread_count_; ++t) width[index(t)] = std::string_view(threads_[index(t)].name).size();
        for (std::size_t i = 0; i < failed_steps_ && i < trace_.size(); ++i) {
            texts.push_back(trace_[i].thread == 0 ? "" : describe(trace_[i]));
            width[index(trace_[i].thread)] = std::max(width[index(trace_[i].thread)], texts.back().size());
        }
        std::string s = "     ";
        for (int t = 1; t <= thread_count_; ++t) s += std::format("{:<{}}  ", threads_[index(t)].name, width[index(t)]);
        s += "\n";
        constexpr std::size_t first = 60, last = 40;  // nobody reads more
        int number = 0;
        for (std::size_t i = 0; i < texts.size(); ++i) {
            if (trace_[i].thread == 0) continue;
            ++number;
            if (i >= first && i + last < texts.size()) {
                if (i == first) s += std::format("     ... {} steps ...\n", texts.size() - first - last);
                continue;
            }
            s += std::format("{:3}  ", number);
            for (int t = 1; t <= thread_count_; ++t) s += std::format("{:<{}}  ", t == trace_[i].thread ? texts[i] : "", width[index(t)]);
            s += location(trace_[i].where) + "\n";
        }
        result.trace = s + "     " + what_ + "\n";
    }

    const Scenario& scenario_;
    Options options_;
    Run* run_ = nullptr;

    std::array<Fiber, max_threads + 1> fibers_;
    std::array<sigjmp_buf, max_threads + 1> escape_{};
#if !defined(W38_ASAN) && !defined(W38_TSAN)
    struct sigaction old_action_ = {};
#endif
    std::array<bool, max_threads + 1> created_{};
    std::array<Thread, max_threads + 1> threads_;
    int thread_count_ = 0;
    int running_ = 0;
    bool starting_ = false;            // the threads go to their first step
    bool ending_ = false;              // all threads are done
    bool destroying_ = false;          // shared destructors are running (cannot throw Stop)
    static_assert(std::atomic<int>::is_always_lock_free && std::atomic<std::uintptr_t>::is_always_lock_free);
    std::atomic<int> crash_caught_{0};
    std::atomic<int> crash_thread_{0};
    std::atomic<std::uintptr_t> crash_address_{0};

    std::vector<Variable> variables_;
    std::size_t used_variables_ = 0;
    std::vector<Object> objects_;
    Clock fences_;                     // what all seq_cst fences so far knew
    Order update_order_ = Order::relaxed;
    std::uint32_t step_ = 0;
    std::uint64_t marks_ = 0;

    std::vector<Step> trace_;
    std::size_t switches_ = 0, failed_steps_ = 0, best_ = 0;
    std::string what_;
    bool failed_ = false;
    bool draining_ = false;            // the execution is over, and the threads only run to their end
    bool redundant_ = false;           // another execution was the same
    int drained_ = 0;

    bool strategy_random_ = false;
    std::uint64_t random_, stay_ = 0;
    std::vector<Decision> path_;
    std::size_t depth_ = 0;
    unsigned sleeping_ = 0;

public:
    bool collect = false;
};

thread_local Engine* Engine::current = nullptr;

Result check(const Scenario& scenario, const Options& options) { return Engine(scenario, options).run(); }

std::vector<Need> weaken_each(const Scenario& scenario, const Options& options) {
    Engine engine(scenario, options);
    engine.collect = true;
    engine.run();
    std::vector<Need> needs;
    for (const auto& [site, was] : engine.sites) {
        std::vector<Order> weaker;
        if (was == Order::seq_cst) {
            weaker = site.kind == Kind::load    ? std::vector{Order::acquire}
                     : site.kind == Kind::store ? std::vector{Order::release}
                                                : std::vector{Order::acq_rel};
        } else if (was == Order::acq_rel) {
            weaker = {Order::acquire, Order::release};
        } else {
            weaker = {Order::relaxed};
        }
        for (Order order : weaker) {
            Need n;
            n.weaken = {site.file, site.line, site.column, order};
            n.was = was;
            constexpr std::array<const char*, 12> kinds = {"load", "store", "update", "compare", "wait", "notify", "fence", "", "", "", "", ""};
            n.operation = kinds[static_cast<std::size_t>(site.kind)];
            Options o = options;
            o.weaken = &n.weaken;
            n.result = check(scenario, o);
            needs.push_back(std::move(n));
        }
    }
    return needs;
}

namespace {
Engine& engine() {
    if (Engine::current == nullptr) {
        std::println(stderr, "a variable of the model checker is used outside of model::check");
        std::abort();
    }
    return *Engine::current;
}
}  // namespace

void require(bool ok, const char* text, Where where) {
    if (!ok) engine().fail(text, where);
}
std::uint64_t now(Where where) { return engine().clock(where); }

namespace detail {
std::uint32_t new_variable(void* address, bool is_atomic, Show show, std::uint64_t value) { return engine().new_variable(address, is_atomic, show, value); }
std::uint32_t at(const void* address, std::uint32_t id) { return engine().at(address, id); }
void set_name(std::uint32_t id, const char* name, std::size_t index) { engine().set_name(id, name, index); }
std::uint64_t load(std::uint32_t id, Order order, Where where) { return engine().load(id, order, where); }
void store(std::uint32_t id, std::uint64_t value, Order order, Where where) { engine().store(id, value, order, where); }
std::uint64_t begin_update(std::uint32_t id, Order order, Where where) { return engine().begin_update(id, order, where); }
void end_update(std::uint32_t id, std::uint64_t value) { engine().end_update(id, value); }
bool compare_exchange(std::uint32_t id, std::uint64_t& expected, std::uint64_t desired, Order success, Order failure, Where where) {
    return engine().compare_exchange(id, expected, desired, success, failure, where);
}
void wait(std::uint32_t id, std::uint64_t old, Order order, Where where) { engine().wait(id, old, order, where); }
void notify(std::uint32_t id, bool all, Where where) { engine().notify(id, all, where); }
void read(std::uint32_t id, std::uint64_t value, Where where) { engine().read(id, value, where); }
void write(std::uint32_t id, std::uint64_t value, Where where) { engine().write(id, value, where); }
void fence(Order order, Where where) { engine().fence(order, where); }
void pause(Where where) { engine().pause(where); }
void made(void* p, std::size_t size, void (*free)(void*)) { engine().made(p, size, free); }
void destroyed(void* p, Where where) { engine().destroyed(p, where); }
}  // namespace detail

}  // namespace w38::model
