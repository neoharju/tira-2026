// Week 33: the functions that you write. The tests are in test.cpp and the
// speed goals in bench.cpp.
//   task 1: summarize, pin_to_cpu, measure      (task1_measure.hpp)
//   task 2: LatencyHistogram, run_open_loop     (task2_latency.cpp)
//   task 3: sum                                 (task3_sum.cpp)
//   task 4: partition                           (task4_partition.cpp)
//   task 5: transpose8                          (task5_transpose8.cpp)
//   task 6: transpose                           (task6_transpose.cpp)
//   task 7: train                               (task7_train.cpp)
//   task 8: poly_eval                           (task8_poly.cpp)
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

#include "vm.hpp"

namespace w33 {

// ---------------------------------------------------------------- Task 1
//
// A measurement that you can trust. The three functions are in
// task1_measure.hpp, because measure is a template.

// The statistics of the samples of a measurement. A percentile p of n sorted
// samples s[0] ... s[n - 1] is the value at the position p * (n - 1). If the
// position is between two samples, the value is between them in the same
// proportion (linear interpolation). For no samples, all values are 0.
struct Summary {
    double min = 0, p25 = 0, median = 0, p75 = 0, max = 0;
    // The size of the interval that holds the middle half of the samples,
    // divided by the median. A quiet machine gives a spread near 0.
    [[nodiscard]] double spread() const { return median > 0 ? (p75 - p25) / median : 0; }
    friend bool operator==(const Summary&, const Summary&) = default;
};

struct Options {
    int warmup = 3;                    // calls before the measurement, without a time
    int samples = 15;                  // the number of samples
    double min_sample_seconds = 1e-3;  // one sample must take at least this long
};

struct Measurement {
    std::uint64_t batch = 1;      // the number of calls in one sample
    std::vector<double> seconds;  // the samples: the time of one call, in seconds
    Summary summary;              // summarize(seconds)
};

// Summary summarize(std::span<const double> samples);
//
// bool pin_to_cpu(int cpu);
//   Makes the calling thread run only on the CPU `cpu`. Returns false, and
//   changes nothing, if that is not possible.
//
// template <class Now, class F>
// Measurement measure(Now&& now, F&& f, const Options& options = {});
//   Measures the time of one call of f(). now() gives the time in seconds as a
//   double. The steps:
//   1. Call f() options.warmup times.
//   2. Find the batch: start with batch = 1. Read the clock, call f() batch
//      times, read the clock again. If the time is at least
//      options.min_sample_seconds, the batch is found. If not, double the batch
//      and do this step again. These calls are not a sample.
//   3. Take options.samples samples. For each sample, read the clock, call f()
//      batch times, and read the clock again. The sample is the time divided by
//      batch.
//   4. Put the samples in `seconds`, in the sequence of the measurement, and
//      their statistics in `summary`.
//   Read the clock only in steps 2 and 3, two times for each batch.

// ---------------------------------------------------------------- Task 2

// The rank of the percentile p (0 <= p <= 100) in count >= 1 sorted values:
// max(1, ceil(p / 100 * count)). Use this function for it. The same formula in
// double is not exact: 99.9 / 100 * 1000 gives 999.0000000000001, and its ceil
// is 1000, not 999. This one computes with integers, with p rounded to a
// thousandth of a per cent.
[[nodiscard]] inline std::uint64_t percentile_rank(double p, std::uint64_t count) {
    if (std::isnan(p)) return 1;
    const auto milli = static_cast<std::uint64_t>(std::llround(std::clamp(p, 0.0, 100.0) * 1000));  // 0 ... 100,000
    const std::uint64_t rank = count / 100'000 * milli + (count % 100'000 * milli + 99'999) / 100'000;
    return std::max<std::uint64_t>(1, rank);
}

// A histogram of latencies in nanoseconds, with a fixed size. It has all values
// below 128 exactly. From 128 on, each power of two [2^e, 2^(e + 1)) is divided
// into 64 buckets of the same width, so a bucket is at most 1/64 of its values
// wide. Values of 2^40 or more (18 minutes) go into the last bucket.
//
//   index_of(v)         = v                                    if v < 128
//                       = 128 + (e - 7) * 64 + (v >> (e - 6)) - 64
//                         with e = floor(log2(v))              if 128 <= v < 2^40
//                       = buckets - 1                          if v >= 2^40
//   highest_value_of(i) = the largest value v with index_of(v) = i
//                         (for the last bucket: 2^40 - 1)
class LatencyHistogram {
public:
    static constexpr std::size_t buckets = 128 + (40 - 7) * 64;  // 2240 counters: 18 KB

    [[nodiscard]] static std::size_t index_of(std::uint64_t value);
    [[nodiscard]] static std::uint64_t highest_value_of(std::size_t index);

    // Adds one value.
    void record(std::uint64_t value);

    [[nodiscard]] std::uint64_t count() const { return count_; }
    // The largest recorded value, exactly (0 if there are no values).
    [[nodiscard]] std::uint64_t max() const { return max_; }

    // The value at the percentile p (0 <= p <= 100): find the bucket of the
    // value with the rank percentile_rank(p, count()), counted from the
    // smallest value. The result is highest_value_of(that bucket), but not more
    // than max(). For no values, the result is 0.
    [[nodiscard]] std::uint64_t percentile(double p) const;

private:
    // [[maybe_unused]]: the starting code of task 2 does not use the counters yet.
    [[maybe_unused]] std::array<std::uint64_t, buckets> counts_{};
    std::uint64_t count_ = 0;
    std::uint64_t max_ = 0;
};

// The service under test, and its clock. All times are in nanoseconds.
struct Server {
    virtual ~Server() = default;
    virtual std::uint64_t now() = 0;
    // Waits until the clock shows `time`. Returns immediately if that time is in the past.
    virtual void wait_until(std::uint64_t time) = 0;
    // Sends request i, and returns when the answer is there.
    virtual void request(std::uint64_t i) = 0;
};

// Sends `requests` requests at a constant rate: request i is planned for
// start + i * interval, where start is the clock at the call. Wait until the
// planned time, send the request, and record the time from the PLANNED time to
// the answer. If the server is slow, the next request is late: send it
// immediately, and its latency still counts from its planned time. This is an
// open-loop measurement without coordinated omission.
void run_open_loop(Server& server, std::uint64_t requests, std::uint64_t interval, LatencyHistogram& histogram);

// ---------------------------------------------------------------- Task 3

// The sum of the values, with AVX2 and more than one accumulator. The additions
// can be in any sequence. (The tests use values for which each sequence gives
// the same result, and other values with a tolerance.)
[[nodiscard]] float sum(std::span<const float> x);

// ---------------------------------------------------------------- Task 4

// Moves the values that are less than `pivot` to the start of `a`, and returns
// their number k: after the call, a[0] ... a[k - 1] are less than pivot and
// a[k] ... are not. The values are the same values as before, in any sequence.
// No branch of the loop depends on the values.
[[nodiscard]] std::size_t partition(std::span<std::int32_t> a, std::int32_t pivot);

// ---------------------------------------------------------------- Task 5

// The transpose of a block of 8 x 8 floats, with AVX2. Row r of the input
// starts at in + r * in_stride, and row r of the output at out + r * out_stride
// (the strides count floats). After the call, value c of output row r is value
// r of input row c. The input and the output do not overlap.
void transpose8(const float* in, std::size_t in_stride, float* out, std::size_t out_stride);

// ---------------------------------------------------------------- Task 6

// The transpose of a matrix. `in` has rows * cols values, row by row:
// in[r * cols + c] is the value of row r and column c. `out` has cols rows of
// `rows` values: out[c * rows + r] = in[r * cols + c]. Use blocks that fit in
// the cache, and your transpose8 inside them. rows and cols can be any numbers.
void transpose(std::span<const float> in, std::span<float> out, std::size_t rows, std::size_t cols);

// ---------------------------------------------------------------- Task 7

// The training run of the profile-guided builds of the interpreter (vm.hpp).
// The build compiles the interpreter with counters, calls train() one time,
// and compiles the interpreter again with the counts of that run. Make the
// run look like production (workload.hpp describes production).
void train(Trainer& trainer);

// ---------------------------------------------------------------- Task 8

// The value of a polynomial for each x[i], with AVX2, FMA and OpenMP threads:
//   out[i] = coeff[0] + coeff[1] * x[i] + ... + coeff[d] * x[i]^d   (d = coeff.size() - 1)
// by the rule of Horner, from the highest coefficient down, with one fused
// multiply-add (std::fma, _mm256_fmadd_ps) for each step:
//   r = coeff[d];  r = fma(r, x[i], coeff[d - 1]);  ...;  r = fma(r, x[i], coeff[0])
// Then each out[i] is exactly the value of the baseline, bit for bit. For no
// coefficients, each out[i] is 0.
void poly_eval(std::span<const float> x, std::span<const float> coeff, std::span<float> out);

// Simple versions for comparison (baseline.cpp and baseline_scalar.cpp).
namespace baseline {
// The AVX2 sum with one accumulator: one chain of additions.
[[nodiscard]] float sum_one_chain(std::span<const float> x);
// The partition with a branch for each value.
[[nodiscard]] std::size_t partition(std::span<std::int32_t> a, std::int32_t pivot);
void transpose8(const float* in, std::size_t in_stride, float* out, std::size_t out_stride);
// Row by row: the reads are in sequence, and each write is in a different cache line.
void transpose(std::span<const float> in, std::span<float> out, std::size_t rows, std::size_t cols);
// One thread, one value at a time.
void poly_eval(std::span<const float> x, std::span<const float> coeff, std::span<float> out);

// Keeps all values, and sorts them for each percentile: what a simple benchmark does.
class SortedLatencies {
public:
    void record(std::uint64_t value) {
        values_.push_back(value);
        sorted_ = false;
    }
    [[nodiscard]] std::uint64_t count() const { return values_.size(); }
    [[nodiscard]] std::uint64_t max() const;
    // The exact value with the rank percentile_rank(p, count()).
    [[nodiscard]] std::uint64_t percentile(double p);

private:
    std::vector<std::uint64_t> values_;
    bool sorted_ = true;
};

// The closed-loop measurement: the next request starts when the answer of the
// last one is there, and the latency counts from the moment of the send. It
// hides the time that requests wait behind a slow one (coordinated omission).
void run_closed_loop(Server& server, std::uint64_t requests, LatencyHistogram& histogram);
}  // namespace baseline

}  // namespace w33
