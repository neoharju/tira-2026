// Tools for the tests of all systems. This file is given.
#pragma once
#include <doctest/doctest.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstddef>
#include <deque>
#include <span>
#include <thread>
#include <vector>

#include "service.hpp"
#include "usage.hpp"

namespace w40 {

// Tests with sanitizers and without optimization are slow: they use less data.
#ifdef __OPTIMIZE__
inline constexpr bool optimized = true;
#else
inline constexpr bool optimized = false;
#endif

// Waits until the service has answered or rejected all of these requests.
template <class Request>
void wait_for_all(std::span<Request> requests) {
    for (const Request& r : requests)
        while (!r.done()) std::this_thread::sleep_for(std::chrono::microseconds(50));
}

// `clients` threads send the requests as fast as they can. Each of them has at
// most `window` requests on its way. So the service has clients * window at
// most, and it must not reject any of them.
template <class S>
void send_all(S& service, std::span<typename S::Request> requests, int clients = 4, std::size_t window = 100) {
    REQUIRE(static_cast<std::size_t>(clients) * window <= always_accepted);
    std::atomic<std::size_t> next{0};
    std::vector<std::jthread> threads;
    for (int c = 0; c < clients; ++c)
        threads.emplace_back([&] {
            std::deque<typename S::Request*> open;
            for (std::size_t i = next.fetch_add(1); i < requests.size(); i = next.fetch_add(1)) {
                if (open.size() == window) {
                    while (!open.front()->done()) std::this_thread::yield();
                    open.pop_front();
                }
                requests[i].planned = requests[i].sent = now_ns();
                service.submit(requests[i]);
                open.push_back(&requests[i]);
            }
        });
    threads.clear();  // joins
    wait_for_all(requests);
}

template <class S>
void send(S& service, typename S::Request& request) {
    request.planned = request.sent = now_ns();
    service.submit(request);
    wait_for_all(std::span(&request, 1));
}

template <class Request>
std::size_t count(std::span<const Request> requests, Status status) {
    return static_cast<std::size_t>(std::ranges::count_if(requests, [&](const Request& r) { return r.status() == status; }));
}

// The number of threads of this program, before a service starts. The first
// thread of a program can bring a helper thread of a sanitizer with it, so we
// start one before we count.
inline int threads_before() {
    std::jthread([] {}).join();
    return UsageMeter::count_threads();
}

// True if the program has at most n threads, now or very soon: Linux needs a
// moment to clear away a thread that has ended.
inline bool at_most_threads(int n) {
    for (int tries = 0; tries < 1000 && UsageMeter::count_threads() > n; ++tries) std::this_thread::sleep_for(std::chrono::milliseconds(10));
    return UsageMeter::count_threads() <= n;
}

// The service ends while many requests wait. Each of them must get exactly one
// answer (a second one stops the program), and all threads must be joined.
template <class Make, class Ask>
void check_shutdown(Make make, Ask ask, std::size_t n) {
    const int before = threads_before();
    auto service = make();
    using S = std::remove_reference_t<decltype(*service)>;
    std::vector<typename S::Request> requests(n);
    ask(std::span(requests));
    for (auto& r : requests) service->submit(r);
    service.reset();
    for (const auto& r : requests) CHECK(r.done());
    CHECK(at_most_threads(before));
}

}  // namespace w40
