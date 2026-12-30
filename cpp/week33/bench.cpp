// Speed goals for week 33. Run in the release build: ./w33_bench [task]
// `./w33_bench machine` shows what the machine tells about its noise.
// Tasks 2, 7 and 8 print more numbers without a goal. The goals were
// calibrated with GCC 16.2 on two virtual machines with 4 cores: an Intel Xeon
// of the Granite Rapids generation, and one of the Emerald Rapids generation.
// Each goal is the lower one of the two. Calibrate them again on the course
// machine (cpp/CALIBRATION.md).
#include <immintrin.h>
#include <omp.h>
#include <sched.h>

#include <algorithm>
#include <cmath>
#include <cstring>
#include <memory>
#include <random>

#include "machine.hpp"
#include "task1_measure.hpp"
#include "tasks.hpp"
#include "tira.hpp"
#include "workload.hpp"

using namespace w33;

namespace {

bool wrong(std::string_view task, std::string_view what) {
    std::println("{:<32} WRONG: {} (run the tests)", task, what);
    return false;
}

// Fast random numbers for large inputs (xorshift64*).
struct Random {
    std::uint64_t s;
    explicit Random(std::uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ULL + 0x632BE59BD9B4E019ULL) {}
    std::uint64_t operator()() {
        s ^= s >> 12;
        s ^= s << 25;
        s ^= s >> 27;
        return s * 0x2545F4914F6CDD1DULL;
    }
};

bool bench_machine() {
    std::print("{}", machine_report());
    return true;
}

// ---------------------------------------------------------------- Task 1

bool bench_measure() {
    const std::string_view task = "task1 a stable measurement";
    const double limit = 0.10;

    cpu_set_t before;
    CPU_ZERO(&before);
    sched_getaffinity(0, sizeof before, &before);
    const int cpu = sched_getcpu();
    const bool pinned = pin_to_cpu(cpu);

    // The function to measure: 8 multiplications, about 25 cycles.
    std::uint64_t x = 1;
    const auto work = [&] { x = multiply_chain(8, x); };
    const Measurement m = measure(steady_now, work, Options{});
    tira::keep(x);

    cpu_set_t pinned_set;
    CPU_ZERO(&pinned_set);
    sched_getaffinity(0, sizeof pinned_set, &pinned_set);
    sched_setaffinity(0, sizeof before, &before);  // the other benchmarks use all CPUs

    if (!pinned || CPU_COUNT(&pinned_set) != 1 || !CPU_ISSET(cpu, &pinned_set)) return wrong(task, "pin_to_cpu did not pin the thread");
    if (m.seconds.size() != static_cast<std::size_t>(Options{}.samples)) return wrong(task, "measure did not take 15 samples");
    const double median = tira::detail::percentile(m.seconds, 0.5);
    const double spread = (tira::detail::percentile(m.seconds, 0.75) - tira::detail::percentile(m.seconds, 0.25)) / median;
    if (!(median > 0) || std::fabs(m.summary.median - median) > 1e-9 * median || std::fabs(m.summary.spread() - spread) > 1e-6)
        return wrong(task, "the summary is not the summary of the samples");
    if (static_cast<double>(m.batch) * median < 0.5 * Options{}.min_sample_seconds)
        return wrong(task, "a sample is much shorter than 1 ms: the batch is too small");

    const bool ok = spread <= limit;
    std::println("{:<32} one call {:6.2f} ns  batch {:>6}  spread {:5.1f}%  limit {:.0f}%  {}", task, median * 1e9, m.batch,
                 100 * spread, 100 * limit, ok ? "ok" : "TOO NOISY");
    return ok;
}

// ---------------------------------------------------------------- Task 2

// A server with its own clock: request i takes service[i] nanoseconds.
struct SimServer final : Server {
    std::vector<std::uint64_t> service;
    std::uint64_t clock = 1'000'000;
    std::uint64_t now() override { return clock; }
    void wait_until(std::uint64_t time) override { clock = std::max(clock, time); }
    void request(std::uint64_t i) override { clock += service[i]; }
};

bool bench_latency() {
    const std::string_view task = "task2 latency histogram";
    const std::size_t n = std::size_t{1} << 22;
    std::vector<std::uint64_t> values;
    std::array<std::uint64_t, 4> want{}, got{};  // p50, p99, p99.9 and the maximum
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            // Latencies of about 100 microseconds, with a tail of some milliseconds.
            Random rng(seed);
            values.resize(n);
            for (auto& v : values) {
                const std::uint64_t r = rng();
                v = 60'000 + (r & 0xFFFF) + ((r >> 16) % 100 == 0 ? (r >> 24) % 5'000'000 : 0);
            }
        },
        [&] {
            baseline::SortedLatencies all;
            for (std::uint64_t v : values) all.record(v);
            want = {all.percentile(50), all.percentile(99), all.percentile(99.9), all.max()};
        },
        [&] {
            LatencyHistogram h;
            for (std::uint64_t v : values) h.record(v);
            got = {h.percentile(50), h.percentile(99), h.percentile(99.9), h.max()};
        },
        [&] {
            for (std::size_t i = 0; i < 3; ++i)
                if (got[i] < want[i] || got[i] > want[i] + want[i] / 64) return false;
            return got[3] == want[3];
        },
        5, 336);
    const bool ok = tira::report(task, t, 12);

    // What coordinated omission hides: a server that answers in 100
    // microseconds, and that stops for 100 ms in 5 of its 10,000 requests. The
    // open loop plans one request in each millisecond.
    SimServer closed, open;
    closed.service.assign(10'000, 100'000);
    for (std::size_t i = 1000; i < closed.service.size(); i += 2000) closed.service[i] = 100'000'000;
    open.service = closed.service;
    LatencyHistogram hc, ho;
    baseline::run_closed_loop(closed, closed.service.size(), hc);
    run_open_loop(open, open.service.size(), 1'000'000, ho);
    const auto ms = [](std::uint64_t ns) { return static_cast<double>(ns) / 1e6; };
    std::println("      a server that stops for 100 ms in 5 of 10,000 requests; the open loop plans 1000 requests in a second (no goal):");
    std::println("      closed loop: p50 {:7.2f} ms  p99 {:7.2f} ms  p99.9 {:7.2f} ms  max {:7.2f} ms", ms(hc.percentile(50)),
                 ms(hc.percentile(99)), ms(hc.percentile(99.9)), ms(hc.max()));
    std::println("      open loop:   p50 {:7.2f} ms  p99 {:7.2f} ms  p99.9 {:7.2f} ms  max {:7.2f} ms", ms(ho.percentile(50)),
                 ms(ho.percentile(99)), ms(ho.percentile(99.9)), ms(ho.max()));
    return ok;
}

// ---------------------------------------------------------------- Task 3

bool bench_sum() {
    // 4096 floats are 16 KB: they stay in the L1 cache, where the chain of
    // additions is the limit, not the memory. The benchmark changes one value
    // before each call, so each call has another result.
    const std::size_t n = 4096;
    const int calls = 20000;
    std::vector<float> a, b;
    double want = 0, got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            a.resize(n);
            for (float& v : a) v = static_cast<float>(static_cast<int>(rng() % 1001) - 500);  // whole numbers: each sum is exact
            b = a;
        },
        [&] {
            double s = 0;
            for (int i = 0; i < calls; ++i) {
                a[static_cast<std::size_t>(i) * 37 % n] += 1.0f;
                s += baseline::sum_one_chain(a);
            }
            want = s;
        },
        [&] {
            double s = 0;
            for (int i = 0; i < calls; ++i) {
                b[static_cast<std::size_t>(i) * 37 % n] += 1.0f;
                s += sum(b);
            }
            got = s;
        },
        [&] { return got == want; }, 9, 332);
    return tira::report("task3 sum, 16 KB", t, 2.6);
}

// ---------------------------------------------------------------- Task 4

bool bench_partition() {
    const std::size_t n = std::size_t{1} << 21;  // 8 MB
    std::vector<std::int32_t> want, got;
    std::int32_t pivot = 0;
    std::size_t k_want = 0, k_got = 0;
    std::int64_t total = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            want.resize(n);
            total = 0;
            for (auto& v : want) {
                v = static_cast<std::int32_t>(rng() % 1'000'000);
                total += v;
            }
            got = want;
            pivot = 300'000 + static_cast<std::int32_t>(rng() % 400'001);  // 30 % to 70 % of the values are less
        },
        [&] { k_want = baseline::partition(want, pivot); }, [&] { k_got = partition(got, pivot); },
        [&] {
            if (k_got != k_want) return false;
            std::int64_t s = 0;
            for (std::size_t i = 0; i < n; ++i) {
                if ((got[i] < pivot) != (i < k_got)) return false;
                s += got[i];
            }
            return s == total;
        },
        9, 333);
    return tira::report("task4 partition", t, 3.2);
}

// ---------------------------------------------------------------- Task 5

bool bench_transpose8() {
    // 32 blocks: 8 KB of input and 8 KB of output, in the L1 cache.
    const std::size_t blocks = 32;
    const int passes = 8000;
    std::vector<float> in_a, in_b, want(64 * blocks), got(64 * blocks);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            in_a.resize(64 * blocks);
            for (float& v : in_a) v = static_cast<float>(rng() % 65536);
            in_b = in_a;
        },
        [&] {
            for (int p = 0; p < passes; ++p) {
                in_a[static_cast<std::size_t>(p) * 29 % in_a.size()] = static_cast<float>(p);
                for (std::size_t b = 0; b < blocks; ++b) baseline::transpose8(in_a.data() + 64 * b, 8, want.data() + 64 * b, 8);
            }
        },
        [&] {
            for (int p = 0; p < passes; ++p) {
                in_b[static_cast<std::size_t>(p) * 29 % in_b.size()] = static_cast<float>(p);
                for (std::size_t b = 0; b < blocks; ++b) transpose8(in_b.data() + 64 * b, 8, got.data() + 64 * b, 8);
            }
        },
        [&] { return got == want; }, 9, 334);
    return tira::report("task5 transpose8", t, 1.5);
}

// ---------------------------------------------------------------- Task 6

bool bench_transpose() {
    const std::size_t rows = 2500, cols = 3999;  // 40 MB, and no multiples of 8
    std::vector<float> in, want(rows * cols), got(rows * cols);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            in.resize(rows * cols);
            for (float& v : in) v = static_cast<float>(rng() % 65536);
        },
        [&] { baseline::transpose(in, want, rows, cols); }, [&] { transpose(in, got, rows, cols); },
        [&] { return std::memcmp(got.data(), want.data(), got.size() * sizeof(float)) == 0; }, 5, 335);
    return tira::report("task6 transpose, 40 MB", t, 2.4);
}

// ---------------------------------------------------------------- Task 7

bool bench_builds() {
#ifdef W33_HAS_BUILDS
    // The same interpreter in four builds, on new production work in each round.
    struct Build {
        std::string_view name;
        RunFn run;
        std::vector<double> ratio;
    };
    std::array<Build, 4> builds = {Build{"-O3 (the baseline)", vm_plain::run, {}}, Build{"link-time optimization", vm_lto::run, {}},
                                   Build{"profile of your training run", vm_pgo::run, {}},
                                   Build{"both", vm_lto_pgo::run, {}}};
    std::vector<double> plain_ms;
    bool same = true;
    for (int round = -1; round < 9; ++round) {
        const std::uint64_t seed = tira::round_seed(337, round);
        std::vector<std::vector<Instr>> programs;
        for (std::uint64_t p = 0; p < 48; ++p) programs.push_back(make_program(Mix::production, 16 + (seed + p) % 33, seed + p));
        const std::vector<Row> rows = make_rows(Mix::production, 4096, seed ^ 0x5555);

        std::array<double, 4> seconds{};
        std::array<Value, 4> result{};
        for (std::size_t k = 0; k < 4; ++k) {
            const std::size_t b = (k + static_cast<std::size_t>(round + 1)) % 4;  // another build starts in each round
            seconds[b] = tira::seconds([&] {
                Value s = 0;
                for (const auto& p : programs) s += builds[b].run(p, rows);
                result[b] = s;
            });
        }
        for (std::size_t b = 1; b < 4; ++b) same = same && result[b] == result[0];
        if (round < 0) continue;
        plain_ms.push_back(seconds[0] * 1e3);
        for (std::size_t b = 0; b < 4; ++b) builds[b].ratio.push_back(seconds[0] / seconds[b]);
    }
    if (!same) return wrong("task7 builds of the interpreter", "the builds give different results");
    const double plain = tira::detail::percentile(plain_ms, 0.5);
    for (const Build& b : builds) {
        const double ratio = tira::detail::percentile(b.ratio, 0.5);
        std::println("task7 {:<30} {:8.2f} ms  {:5.2f}x  (no goal: the tests are the goal)", b.name, plain / ratio, ratio);
    }
#else
    std::println("task7: the builds with link-time optimization and a profile need GCC and the release preset (no goal)");
#endif
    return true;
}

// ---------------------------------------------------------------- Task 8

// The fastest that this machine can compute: each thread does fused
// multiply-adds on 12 independent registers (enough to saturate dual-port
// 4- or 5-cycle FMA pipelines without spilling YMM registers). Distinct seeds
// and increments prevent the compiler's GVN from collapsing the chains into one.
// Returns the floating-point operations in a second (an FMA of 8 floats counts as 16).
double peak_flops() {
    const std::uint64_t rounds = 4'000'000;
    double best = 0;
    for (int rep = 0; rep < 5; ++rep) {
        const double seconds = tira::seconds([&] {
#pragma omp parallel
            {
                const __m256 a = _mm256_set1_ps(0.999999f);
                const __m256 b0 = _mm256_set1_ps(1e-7f), b1 = _mm256_set1_ps(2e-7f);
                __m256 r0 = _mm256_set1_ps(1.0f), r1 = _mm256_set1_ps(2.0f), r2 = _mm256_set1_ps(3.0f), r3 = _mm256_set1_ps(4.0f);
                __m256 r4 = _mm256_set1_ps(5.0f), r5 = _mm256_set1_ps(6.0f), r6 = _mm256_set1_ps(7.0f), r7 = _mm256_set1_ps(8.0f);
                __m256 r8 = _mm256_set1_ps(9.0f), r9 = _mm256_set1_ps(10.0f), r10 = _mm256_set1_ps(11.0f), r11 = _mm256_set1_ps(12.0f);
                for (std::uint64_t i = 0; i < rounds; ++i) {
                    r0 = _mm256_fmadd_ps(r0, a, b0);
                    r1 = _mm256_fmadd_ps(r1, a, b1);
                    r2 = _mm256_fmadd_ps(r2, a, b0);
                    r3 = _mm256_fmadd_ps(r3, a, b1);
                    r4 = _mm256_fmadd_ps(r4, a, b0);
                    r5 = _mm256_fmadd_ps(r5, a, b1);
                    r6 = _mm256_fmadd_ps(r6, a, b0);
                    r7 = _mm256_fmadd_ps(r7, a, b1);
                    r8 = _mm256_fmadd_ps(r8, a, b0);
                    r9 = _mm256_fmadd_ps(r9, a, b1);
                    r10 = _mm256_fmadd_ps(r10, a, b0);
                    r11 = _mm256_fmadd_ps(r11, a, b1);
                }
                const __m256 s0 = _mm256_add_ps(_mm256_add_ps(r0, r1), _mm256_add_ps(r2, r3));
                const __m256 s1 = _mm256_add_ps(_mm256_add_ps(r4, r5), _mm256_add_ps(r6, r7));
                const __m256 s2 = _mm256_add_ps(_mm256_add_ps(r8, r9), _mm256_add_ps(r10, r11));
                tira::keep(_mm256_add_ps(_mm256_add_ps(s0, s1), s2));
            }
        });
        best = std::max(best, static_cast<double>(rounds) * 12 * 16 * tira::threads() / seconds);
    }
    return best;
}

// The bytes in a second that the memory moves when all threads read one large
// array and write another one: 4 bytes read, and 8 bytes for the write (the
// CPU first reads the cache line that it writes).
double memory_bytes_per_second(std::span<const float> x, std::span<float> out) {
    const float* p = x.data();
    float* q = out.data();
    const std::size_t n = x.size() - x.size() % 8;
    double best = 0;
    for (int rep = 0; rep < 5; ++rep) {
        const double seconds = tira::seconds([&] {
#pragma omp parallel for schedule(static)
            for (std::size_t i = 0; i < n; i += 8) _mm256_storeu_ps(q + i, _mm256_loadu_ps(p + i));
        });
        best = std::max(best, static_cast<double>(n) * 12 / seconds);
    }
    return best;
}

bool bench_poly() {
    const std::string_view task = "task8 polynomial, degree 64";
    // 1 MB of input and 1 MB of output: with 4 threads each part stays in the
    // L2 cache of its core, so the computation is the limit, not the memory.
    const std::size_t n = std::size_t{1} << 18;
    const int passes = 24;
    std::vector<float> x_a, x_b, coeff, want(n), got(n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            x_a.resize(n);
            for (float& v : x_a) v = static_cast<float>(rng() % 20001) / 10000.0f - 1.0f;  // -1 ... 1
            x_b = x_a;
            coeff.resize(65);
            for (float& c : coeff) c = static_cast<float>(rng() % 2001) / 1000.0f - 1.0f;
        },
        [&] {
            for (int p = 0; p < passes; ++p) {
                x_a[static_cast<std::size_t>(p) * 4099 % n] = static_cast<float>(p % 17) * 0.05f - 0.4f;  // another input for each pass
                baseline::poly_eval(x_a, coeff, want);
            }
        },
        [&] {
            for (int p = 0; p < passes; ++p) {
                x_b[static_cast<std::size_t>(p) * 4099 % n] = static_cast<float>(p % 17) * 0.05f - 0.4f;
                poly_eval(x_b, coeff, got);
            }
        },
        [&] { return std::memcmp(got.data(), want.data(), n * sizeof(float)) == 0; }, 9, 338);
    const bool ok = tira::report(task, t, 42);

    // The position on the roofline (no goal): 256 MB of input and of output, more than the caches.
    // Parallel first-touch places each thread's static slice on its local NUMA node.
    const std::size_t big = std::size_t{1} << 26;
    auto bx_mem = std::make_unique_for_overwrite<float[]>(big);
    auto bo_mem = std::make_unique_for_overwrite<float[]>(big);
    std::span<float> bx(bx_mem.get(), big), bo(bo_mem.get(), big);
    const std::uint64_t base_seed = tira::round_seed(339, 0);
#pragma omp parallel
    {
        Random trng(base_seed + static_cast<std::uint64_t>(omp_get_thread_num()));
#pragma omp for schedule(static)
        for (std::size_t i = 0; i < big; ++i) {
            bx[i] = static_cast<float>(trng() % 20001) / 10000.0f - 1.0f;
            bo[i] = 0.0f;
        }
    }
    const double peak = peak_flops();
    // Measure DRAM bandwidth directly from the write-allocate copy (12 B/value).
    // Do not fold poly_eval's time into `memory` at 12 B/value: non-temporal stores
    // (_mm256_stream_ps) bypass write-allocate and transfer only 8 B/value.
    const double memory = memory_bytes_per_second(bx, bo);
    const std::array<std::size_t, 7> degrees = {1, 2, 4, 8, 16, 32, 64};
    std::array<double, 7> seconds{};
    for (std::size_t d = 0; d < degrees.size(); ++d) {
        const std::vector<float> c(degrees[d] + 1, 0.5f);
        seconds[d] = 1e9;
        for (int rep = 0; rep < 5; ++rep) seconds[d] = std::min(seconds[d], tira::seconds([&] { poly_eval(bx, c, bo); }));
    }
    std::println("      the roofline of this machine with {} threads: about {:.0f} GFLOP/s, and about {:.0f} GB/s of memory (12 B/value write-allocate)",
                 tira::threads(), peak / 1e9, memory / 1e9);
    for (std::size_t d = 0; d < degrees.size(); ++d) {
        const double intensity = 2.0 * static_cast<double>(degrees[d]) / 12;  // operations for each byte that moves (write-allocate)
        const double flops = 2.0 * static_cast<double>(degrees[d]) * static_cast<double>(big) / seconds[d];
        const double roof = std::min(peak, intensity * memory);
        std::println("      degree {:>2}: {:5.2f} operations for each byte, {:6.1f} GFLOP/s, {:3.0f}% of the roof ({})", degrees[d],
                     intensity, flops / 1e9, 100 * flops / roof, peak < intensity * memory ? "the computation" : "the memory");
    }
    std::println("      (the roofline has no goal; non-temporal streaming stores move 8 B/value and can exceed the 12 B/value memory roof)");
    return ok;
}

}  // namespace

int main(int argc, char** argv) {
    tira::Benchmarks b{{{"machine", bench_machine},
                        {"task1", bench_measure},
                        {"task2", bench_latency},
                        {"task3", bench_sum},
                        {"task4", bench_partition},
                        {"task5", bench_transpose8},
                        {"task6", bench_transpose},
                        {"task7", bench_builds},
                        {"task8", bench_poly}}};
    return b.run(argc, argv);
}
