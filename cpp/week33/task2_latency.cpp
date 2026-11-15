// Task 2: a histogram of latencies with a fixed size, and an open-loop
// measurement. tasks.hpp gives the rules of the buckets. Now run_open_loop is
// the closed loop of the baseline: it measures from the moment of the send, and
// it hides the time that a request waits behind a slow one.
#include <bit>

#include "tasks.hpp"

namespace w33 {

std::size_t LatencyHistogram::index_of(std::uint64_t value) {
    (void)value;  // TODO
    return 0;
}

std::uint64_t LatencyHistogram::highest_value_of(std::size_t index) {
    (void)index;  // TODO
    return 0;
}

void LatencyHistogram::record(std::uint64_t value) {
    (void)value;  // TODO: counts_, count_ and max_
}

std::uint64_t LatencyHistogram::percentile(double p) const {
    (void)p;  // TODO
    return 0;
}

void run_open_loop(Server& server, std::uint64_t requests, std::uint64_t interval, LatencyHistogram& histogram) {
    (void)interval;  // TODO: plan request i for start + i * interval
    for (std::uint64_t i = 0; i < requests; ++i) {
        const std::uint64_t sent = server.now();
        server.request(i);
        histogram.record(server.now() - sent);
    }
}

}  // namespace w33
