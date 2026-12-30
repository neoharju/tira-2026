// Week 40: a histogram of latencies with a fixed size. This file is given.
//
// The buckets are exponential: bucket i holds the values from 2^(i / 32) to
// 2^((i + 1) / 32) nanoseconds, so each bucket is 2.2 % wide, for a microsecond
// and for a minute. The exponential histograms of OpenTelemetry and the native
// histograms of Prometheus have the same buckets. The histogram of week 33 has
// linear buckets inside each power of two, and it does not need a logarithm.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace w40 {

class LatencyHistogram {
public:
    static constexpr int per_octave = 32;
    static constexpr int octaves = 40;  // up to 2^40 ns, which is 18 minutes

    void record(std::uint64_t ns) {
        ++counts_[bucket_of(ns)];
        ++count_;
        max_ = std::max(max_, ns);
    }

    void add(const LatencyHistogram& other) {
        for (std::size_t i = 0; i < counts_.size(); ++i) counts_[i] += other.counts_[i];
        count_ += other.count_;
        max_ = std::max(max_, other.max_);
    }

    [[nodiscard]] std::uint64_t count() const { return count_; }
    [[nodiscard]] std::uint64_t max() const { return max_; }

    // The latency that p per cent of the requests did not exceed: the upper end
    // of its bucket, so at most 2.2 % too high. 0 if there are no values.
    [[nodiscard]] double percentile(double p) const {
        if (count_ == 0) return 0;
        if (std::isnan(p)) p = 0.0;
        // Exact integer rank (matching week 33) avoids floating-point ceil overshoots
        // such as ceil(99.9 / 100 * 1000) == 1000.
        const auto milli = static_cast<std::uint64_t>(std::llround(std::clamp(p, 0.0, 100.0) * 1000));
        const std::uint64_t rank = std::max<std::uint64_t>(1, count_ / 100'000 * milli + (count_ % 100'000 * milli + 99'999) / 100'000);
        std::uint64_t seen = 0;
        for (std::size_t i = 0; i < counts_.size(); ++i) {
            seen += counts_[i];
            if (seen >= rank) return std::min(std::exp2(static_cast<double>(i + 1) / per_octave), static_cast<double>(max_));
        }
        return static_cast<double>(max_);
    }

    [[nodiscard]] static std::size_t bucket_of(std::uint64_t ns) {
        if (ns <= 1) return 0;
        return std::min(buckets - 1, static_cast<std::size_t>(std::log2(static_cast<double>(ns)) * per_octave));
    }

private:
    static constexpr std::size_t buckets = std::size_t{per_octave} * octaves;
    std::array<std::uint64_t, buckets> counts_{};
    std::uint64_t count_ = 0, max_ = 0;
};

}  // namespace w40
