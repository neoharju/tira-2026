// Week 40: the interface between the clients and a service. This file is given:
// you do not change it, and the grader uses its own copy.
//
// A client makes a request, and the service answers it some time later, from
// any of its threads. In a real server, a network library is between the two.
// Here they share memory, so we measure the service and not the network.
#pragma once
#include <atomic>
#include <chrono>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#ifdef __SANITIZE_ADDRESS__  // the preset debug
#include <sanitizer/asan_interface.h>
#endif

namespace w40 {

// A service can reject a request because too many others wait. But the clients
// can expect that it takes this many at the same time.
inline constexpr std::size_t always_accepted = 1000;

// The clock of all measurements, in nanoseconds. It never goes back.
[[nodiscard]] inline std::uint64_t now_ns() {
    const auto t = std::chrono::steady_clock::now().time_since_epoch();
    return static_cast<std::uint64_t>(std::chrono::duration_cast<std::chrono::nanoseconds>(t).count());
}

enum class Status : std::uint8_t { waiting, answered, rejected };

// One request on its way: the question of a client, and room for the answer.
// Each request starts on its own cache line, so that two threads that answer
// two requests do not disturb each other.
template <class Q, class A>
struct alignas(64) Request {
    using Question = Q;
    using Answer = A;

    Question question{};
    Answer answer{};

    // The service writes `answer`, and then it calls reply(). If it cannot
    // answer, it calls reject(). It calls exactly one of the two, one time, from
    // any thread. After the call, the request belongs to the client again: the
    // service must not read it or write it any more. In the preset debug,
    // AddressSanitizer stops a service that does it ("use-after-poison").
    void reply() { finish(Status::answered); }
    void reject() { finish(Status::rejected); }

    // For the client.
    [[nodiscard]] Status status() const {
        const Status s = status_.load(std::memory_order_acquire);
        if (s != Status::waiting) open();
        return s;
    }
    [[nodiscard]] bool done() const { return status() != Status::waiting; }
    std::uint64_t planned = 0;   // when the client wanted to send it
    std::uint64_t sent = 0;      // when submit() was called
    std::uint64_t finished = 0;  // when the service called reply() or reject()

    ~Request() { open(); }

private:
    void finish(Status s) {
        finished = now_ns();
        close();
        // Release: the client that sees the new status also sees the answer.
        if (status_.exchange(s, std::memory_order_acq_rel) != Status::waiting) {
            std::fputs("a service answered the same request two times\n", stderr);
            std::abort();
        }
    }

    // The question and the answer are closed for everybody from reply() until
    // the client has seen the new status. Without AddressSanitizer, nothing happens.
#ifdef __SANITIZE_ADDRESS__
    void close() const { __asan_poison_memory_region(&question, bytes()); }
    void open() const { __asan_unpoison_memory_region(&question, bytes()); }
    std::size_t bytes() const {
        return static_cast<std::size_t>(reinterpret_cast<std::uintptr_t>(&planned) - reinterpret_cast<std::uintptr_t>(&question));
    }
#else
    void close() const {}
    void open() const {}
#endif

    std::atomic<Status> status_{Status::waiting};
};

// A service. The constructor of a service loads its data and starts its threads.
template <class Q, class A>
class Service {
public:
    using Request = w40::Request<Q, A>;

    Service() = default;
    Service(const Service&) = delete;
    Service& operator=(const Service&) = delete;

    // The destructor joins all threads of the service. Each request that has no
    // answer at this moment gets one: reply() or reject().
    virtual ~Service() = default;

    // Takes a request. The clients call it from their own threads, sometimes
    // from more than one at the same time. It must not wait for the answer. A
    // slow submit() delays the next requests, as in a real server, where the
    // network thread calls it. It can reject a request at once, but not while
    // fewer than `always_accepted` requests are on their way.
    virtual void submit(Request& request) = 0;
};

// What the operator of a service decides.
struct Options {
    int threads = 8;  // the service can start this many threads, not more
};

}  // namespace w40
