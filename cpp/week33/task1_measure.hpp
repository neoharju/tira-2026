// Task 1: a measurement that you can trust. tasks.hpp tells what the three
// functions must do. Now measure() measures each call alone, without a
// warm-up: for a short function, the samples are mostly the noise of the clock.
#pragma once
#include <sched.h>

#include <algorithm>
#include <span>

#include "tasks.hpp"

namespace w33 {

[[nodiscard]] inline Summary summarize(std::span<const double> samples) {
    (void)samples;  // TODO
    return {};
}

[[nodiscard]] inline bool pin_to_cpu(int cpu) {
    (void)cpu;  // TODO: sched_setaffinity
    return false;
}

template <class Now, class F>
[[nodiscard]] Measurement measure(Now&& now, F&& f, const Options& options = {}) {
    Measurement m;
    for (int s = 0; s < options.samples; ++s) {  // TODO: a warm-up, and a batch that is long enough
        const double start = now();
        f();
        m.seconds.push_back(now() - start);
    }
    m.summary = summarize(m.seconds);
    return m;
}

}  // namespace w33
