// Week 40: the clients. They send requests to a service and measure how long the
// answers take. This file is given.
#pragma once
#include <immintrin.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <span>
#include <thread>
#include <vector>

#include "histogram.hpp"
#include "service.hpp"

namespace w40 {

// Random numbers (splitmix64): small, fast, and the same on every machine.
struct Random {
    std::uint64_t state;
    explicit Random(std::uint64_t seed) : state(seed) {}
    std::uint64_t operator()() {
        std::uint64_t z = (state += 0x9E3779B97F4A7C15ULL);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    }
    std::uint64_t below(std::uint64_t bound) { return (*this)() % bound; }
    double unit() { return static_cast<double>((*this)() >> 11) * 0x1.0p-53; }  // 0 <= x < 1
};

struct Load {
    double rate = 1000;    // requests in a second
    double seconds = 2;    // the part of the run that counts
    double warmup = 0.5;   // before it, with the same rate: caches and allocators get warm
    double patience = 1;   // how long the clients wait after the last request
    std::uint64_t seed = 1;
};

// The times at which independent clients send their requests: a Poisson
// process. The gaps between two requests are random, with an exponential
// distribution whose mean is 1 / rate. So sometimes several requests come
// nearly at the same time, and sometimes none comes for a while. Real clients
// behave like this, because they do not know of each other. In nanoseconds
// after the start, for the time from 0 to `seconds`.
[[nodiscard]] inline std::vector<std::uint64_t> poisson_arrivals(double rate, double seconds, std::uint64_t seed) {
    Random random(seed);
    std::vector<std::uint64_t> times;
    times.reserve(static_cast<std::size_t>(rate * seconds * 1.1) + 16);
    for (double t = 0;;) {
        t += -std::log(1 - random.unit()) / rate;
        if (t >= seconds) return times;
        times.push_back(static_cast<std::uint64_t>(t * 1e9));
    }
}

// Waits until the clock shows t: it sleeps if there is much time, and it spins
// for the last part, because the operating system wakes a thread too late.
inline void wait_until(std::uint64_t t) {
    for (std::uint64_t now = now_ns(); now < t; now = now_ns()) {
        if (t - now > 300'000)
            std::this_thread::sleep_for(std::chrono::nanoseconds(t - now - 200'000));
        else
            _mm_pause();
    }
}

struct Result {
    double seconds = 0;        // the part that counts
    LatencyHistogram latency;  // from the planned time of each request to its answer
    LatencyHistogram delay;    // from the planned time to the call of submit()
    std::uint64_t requests = 0, answered = 0, rejected = 0;
    std::uint64_t lost = 0;     // no answer when the patience of the clients ended
    std::uint64_t pending = 0;  // of all requests, also of the warm-up: they still belong to the service
    double throughput = 0;      // answers in a second, in the part that counts
};

// The open loop: request i goes out at its planned time arrivals[i], whether the
// service is ready for it or not. Its latency counts from the planned time. So
// if a slow service delays the client itself, that delay counts too, and
// nothing is left out ("coordinated omission", week 33).
//
// Returns when all requests are done, or when the patience of the clients ends.
// Then result.pending requests still belong to the service: destroy the service
// before you destroy the requests.
template <class S>
Result run_open_loop(S& service, std::span<typename S::Request> requests, std::span<const std::uint64_t> arrivals, const Load& load) {
    const std::uint64_t start = now_ns() + 1'000'000;
    for (std::size_t i = 0; i < arrivals.size(); ++i) {
        auto& r = requests[i];
        r.planned = start + arrivals[i];
        wait_until(r.planned);
        r.sent = now_ns();
        service.submit(r);
    }

    const auto ns = [](double seconds) { return static_cast<std::uint64_t>(seconds * 1e9); };
    const std::uint64_t first = start + ns(load.warmup), last = start + ns(load.warmup + load.seconds);
    const std::uint64_t end = std::max(last, now_ns()) + ns(load.patience);
    for (std::size_t i = arrivals.size(); i-- > 0;)  // from the last one: it is usually the last to finish
        while (!requests[i].done() && now_ns() < end) std::this_thread::sleep_for(std::chrono::microseconds(100));

    Result result;
    result.seconds = load.seconds;
    std::uint64_t in_time = 0;
    for (std::size_t i = 0; i < arrivals.size(); ++i) {
        const auto& r = requests[i];
        const Status status = r.status();
        result.pending += status == Status::waiting;
        in_time += status == Status::answered && r.finished >= first && r.finished < last;
        if (r.planned < first) continue;  // the warm-up
        ++result.requests;
        result.delay.record(r.sent - r.planned);
        if (status == Status::rejected) {
            ++result.rejected;
        } else if (status == Status::answered && r.finished <= end) {
            ++result.answered;
            result.latency.record(r.finished - r.planned);
        } else {  // the client went away. It waited at least this long, and we must not hide it.
            ++result.lost;
            result.latency.record(end - r.planned);
        }
    }
    result.throughput = load.seconds > 0 ? static_cast<double>(in_time) / load.seconds : 0.0;
    return result;
}

// The closed loop: `clients` threads, and each of them sends its next request
// only after it has the answer to the last one. If the service is slow, the
// clients are slow too, and they never see a queue that is longer than
// `clients`. We need it only to show what is wrong with it.
template <class S>
Result run_closed_loop(S& service, std::span<typename S::Request> requests, int clients) {
    std::atomic<std::size_t> next{0};
    const std::uint64_t start = now_ns();
    {
        std::vector<std::jthread> threads;
        for (int c = 0; c < clients; ++c)
            threads.emplace_back([&] {
                for (std::size_t i = next.fetch_add(1); i < requests.size(); i = next.fetch_add(1)) {
                    requests[i].planned = requests[i].sent = now_ns();
                    service.submit(requests[i]);
                    while (!requests[i].done()) _mm_pause();
                }
            });
    }
    Result result;
    result.seconds = static_cast<double>(now_ns() - start) * 1e-9;
    result.requests = requests.size();
    for (const auto& r : requests) {
        result.answered += r.status() == Status::answered;
        result.rejected += r.status() == Status::rejected;
        if (r.status() == Status::answered) result.latency.record(r.finished - r.planned);
    }
    result.throughput = result.seconds > 0 ? static_cast<double>(result.answered) / result.seconds : 0.0;
    return result;
}

}  // namespace w40
