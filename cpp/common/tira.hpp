// Small helpers shared by the tests and benchmarks.
#pragma once
#include <omp.h>

#include <algorithm>
#include <cassert>
#include <cctype>
#include <charconv>
#include <chrono>
#include <concepts>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <print>
#include <random>
#include <string>
#include <string_view>
#include <type_traits>
#include <vector>

namespace tira {

// True if this CPU supports AVX-512 Foundation (avx512f), as used in weeks 18,
// 25, and 26. Kernels that also use avx512vl/bw/dq check those extensions too.
[[nodiscard]] inline bool has_avx512() {
#if (defined(__x86_64__) || defined(_M_X64)) && (defined(__GNUC__) || defined(__clang__))
    __builtin_cpu_init();  // needed if this runs before main()
    return __builtin_cpu_supports("avx512f");
#else
    return false;
#endif
}

// Explicit compiler memory barrier for benchmark loops that write to memory
// without passing a container to keep().
inline void clobber_memory() { asm volatile("" : : : "memory"); }

// Tells the compiler that `value` is used, so it does not delete the
// computation that produced it. The non-const overload also marks trivially
// copyable lvalues as read-write so the compiler cannot constant-fold or break
// loop-carried dependencies across iterations.
namespace detail {
#ifdef __SIZEOF_INT128__
__extension__ using int128_t = __int128;
__extension__ using uint128_t = unsigned __int128;
template <class T>
inline constexpr bool is_int128_v =
    std::is_same_v<std::remove_cv_t<T>, int128_t> || std::is_same_v<std::remove_cv_t<T>, uint128_t>;
#else
template <class T>
inline constexpr bool is_int128_v = false;
#endif
}  // namespace detail

template <class T>
void keep(const T& value) {
#if defined(__x86_64__) || defined(__i386__)
    constexpr bool is_simd_vector =
        std::is_trivially_copyable_v<T> && !std::is_scalar_v<T> && !detail::is_int128_v<T> && !std::is_class_v<T> &&
        !std::is_union_v<T> && !std::is_array_v<T> && !std::is_void_v<T> && !std::is_function_v<T>;
#if defined(__SSE2__)
    if constexpr ((std::is_floating_point_v<T> && sizeof(T) <= 8) || (is_simd_vector && sizeof(T) == 16)) {
        asm volatile("" : : "x,m"(value) : "memory");
        return;
    }
#endif
#if defined(__AVX__)
    if constexpr (is_simd_vector && sizeof(T) == 32) {
        asm volatile("" : : "x,m"(value) : "memory");
        return;
    }
#endif
#if defined(__AVX512F__)
    if constexpr (is_simd_vector && sizeof(T) == 64) {
        asm volatile("" : : "v,m"(value) : "memory");
        return;
    }
#endif
#endif
    asm volatile("" : : "r,m"(value) : "memory");
}

template <class T>
    requires std::is_trivially_copyable_v<T>
void keep(T& value) {
    // Use single-alternative register constraints (+r / +x / +v) rather than +r,m / +x,m:
    // GCC 15 with -O1 -fsanitize=address,undefined can fail to store back the register
    // alternative into an ASan-instrumented stack slot when a multi-alternative "+" is used.
    // Keep the "memory" clobber so stores through pointers/aliases cannot be dead-store eliminated.
    if constexpr ((std::is_integral_v<T> || std::is_pointer_v<T> || std::is_enum_v<T>) && sizeof(T) <= sizeof(void*)) {
        asm volatile("" : "+r"(value) : : "memory");
    } else {
#if defined(__x86_64__) || defined(__i386__)
        constexpr bool is_simd_vector =
            !std::is_scalar_v<T> && !detail::is_int128_v<T> && !std::is_class_v<T> && !std::is_union_v<T> &&
            !std::is_array_v<T> && !std::is_void_v<T> && !std::is_function_v<T>;
#if defined(__SSE2__)
        if constexpr ((std::is_floating_point_v<T> && sizeof(T) <= 8) || (is_simd_vector && sizeof(T) == 16)) {
            asm volatile("" : "+x"(value) : : "memory");
            return;
        }
#endif
#if defined(__AVX__)
        if constexpr (is_simd_vector && sizeof(T) == 32) {
            asm volatile("" : "+x"(value) : : "memory");
            return;
        }
#endif
#if defined(__AVX512F__)
        if constexpr (is_simd_vector && sizeof(T) == 64) {
            asm volatile("" : "+v"(value) : : "memory");
            return;
        }
#endif
#endif
        asm volatile("" : "+m"(value) : : "memory");
    }
}

// The number of threads that OpenMP uses: OMP_NUM_THREADS if it is set,
// otherwise the number of hardware threads.
[[nodiscard]] inline unsigned threads() { return static_cast<unsigned>(omp_get_max_threads()); }

template <class F>
[[nodiscard]] double seconds(F&& f) {
    const auto start = std::chrono::steady_clock::now();
    f();
    return std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count();
}

// ---------------------------------------------------------------- Seeds
//
// The seeds of the benchmark inputs. TIRA_SEED selects them:
//
// * Not set: the same inputs in each run. Use this to compare your runs.
// * A number: other fixed inputs. The grader can give each student a number.
// * "random": new inputs from std::random_device in each round. The grader
//   uses this for the goals. Then a program cannot know the inputs before
//   the round, and it cannot keep earlier results.

namespace detail {
inline std::uint64_t splitmix(std::uint64_t x) {
    x += 0x9E3779B97F4A7C15ULL;
    x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
    x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
    return x ^ (x >> 31);
}

struct SeedMode {
    bool random = false;
    std::uint64_t base = 0;
};

inline SeedMode seed_mode() {
    static const SeedMode mode = [] {
        SeedMode m;
        const char* s = std::getenv("TIRA_SEED");
        if (s == nullptr || *s == '\0') return m;
        const std::string_view sv{s};
        if (sv == "random") {
            m.random = true;
            return m;
        }
        const auto [ptr, ec] = std::from_chars(sv.data(), sv.data() + sv.size(), m.base);
        if (ec != std::errc{} || ptr != sv.data() + sv.size()) {
            std::println(stderr, "TIRA_SEED must be a non-negative integer or \"random\"; using the default inputs");
            m.base = 0;
        }
        return m;
    }();
    return mode;
}
}  // namespace detail

// Gives the seed of round `round` of a benchmark. `salt` makes the inputs of
// different benchmarks different. Round -1 is the warm-up.
[[nodiscard]] inline std::uint64_t round_seed(std::uint64_t salt, int round) {
    const detail::SeedMode m = detail::seed_mode();
    if (m.random) {
        std::random_device device;  // main() started before this read, thus no static initializer can see the seed
        return (std::uint64_t{device()} << 32) ^ device();
    }
    return detail::splitmix(m.base ^ detail::splitmix(salt ^ (static_cast<std::uint64_t>(round + 2) << 40)));
}

// ---------------------------------------------------------------- Timing

struct Timing {
    double baseline = 0, yours = 0;  // The medians, in seconds.
    double ratio = 0;                // The median of baseline / yours in the rounds.
    double spread = 0;               // (75th percentile - 25th percentile of the ratios) / ratio.
    bool fresh = false;              // True if each round had new inputs (compare_fresh).
    bool ok = true;                  // False if a result of a measured round was not correct.
    [[nodiscard]] double speedup() const { return ratio; }
};

namespace detail {
inline double percentile(std::vector<double> v, double p) {
    if (v.empty()) return 0.0;
    std::ranges::sort(v);
    const double clamped = std::clamp(p, 0.0, 1.0);
    const double at = clamped * static_cast<double>(v.size() - 1);
    const auto lo = static_cast<std::size_t>(at);
    const std::size_t hi = std::min(lo + 1, v.size() - 1);
    return v[lo] + (v[hi] - v[lo]) * (at - static_cast<double>(lo));
}

inline Timing summary(const std::vector<double>& tb, const std::vector<double>& ty) {
    if (tb.empty() || ty.empty()) return {};
    std::vector<double> r;
    r.reserve(tb.size());
    for (std::size_t i = 0; i < tb.size(); ++i) r.push_back(ty[i] > 0.0 ? tb[i] / ty[i] : 0.0);
    Timing t;
    t.baseline = percentile(tb, 0.5);
    t.yours = percentile(ty, 0.5);
    t.ratio = percentile(r, 0.5);
    t.spread = t.ratio > 0.0 ? (percentile(r, 0.75) - percentile(r, 0.25)) / t.ratio : 0.0;
    return t;
}
}  // namespace detail

// Measures a goal. Each round (also the warm-up) has these steps:
//
// 1. fresh(seed) makes new inputs. This step has no time measurement.
// 2. baseline() and yours() use the inputs. The function measures the time of
//    each. The function that starts first changes in each round.
// 3. check() tells if your result of this round is correct. This step has no
//    time measurement.
//
// Each round has new inputs, and the grader does a check of each result.
// Thus a program cannot keep the results of earlier calls and use them.
// The order changes in each round (with an even default count so both orders
// balance symmetrically in the median). The speedup is the median of the
// ratios of the rounds.
template <class F, class B, class Y, class C>
[[nodiscard]] Timing compare_fresh(F&& fresh, B&& baseline, Y&& yours, C&& check, int rounds = 10,
                                   std::uint64_t salt = 0) {
    assert(rounds > 0);
    if (rounds <= 0) return {};
    std::vector<double> tb, ty;
    tb.reserve(static_cast<std::size_t>(rounds));
    ty.reserve(static_cast<std::size_t>(rounds));
    Timing t;
    for (int r = -1; r < rounds; ++r) {
        fresh(round_seed(salt, r));
        double b = 0, y = 0;
        if (r % 2 == 0) {  // The order changes in each round. Thus no side always starts first.
            b = seconds(baseline);
            y = seconds(yours);
        } else {
            y = seconds(yours);
            b = seconds(baseline);
        }
        if (!check()) {
            t.ok = false;
            break;
        }
        if (r >= 0) {
            tb.push_back(b);
            ty.push_back(y);
        }
    }
    if (!t.ok) return t;
    t = detail::summary(tb, ty);
    t.fresh = true;
    return t;
}

// Measures `baseline` and `yours` in alternating turns, with the same inputs,
// `rounds` times each, after one warm-up run of each. Use this only for numbers
// without a goal, because a program can keep the result of an earlier call.
// Goals use compare_fresh.
template <class B, class Y>
[[nodiscard]] Timing compare(B&& baseline, Y&& yours, int rounds = 10) {
    assert(rounds > 0);
    if (rounds <= 0) return {};
    baseline();
    yours();
    std::vector<double> tb, ty;
    tb.reserve(static_cast<std::size_t>(rounds));
    ty.reserve(static_cast<std::size_t>(rounds));
    for (int r = 0; r < rounds; ++r) {
        double b = 0, y = 0;
        if (r % 2 == 0) {
            b = seconds(baseline);
            y = seconds(yours);
        } else {
            y = seconds(yours);
            b = seconds(baseline);
        }
        tb.push_back(b);
        ty.push_back(y);
    }
    return detail::summary(tb, ty);
}

// Shows one line of results. Returns true if the speedup reaches the goal.
// A goal is reached only if each round had new inputs.
[[nodiscard]] inline bool report(std::string_view task, Timing t, double goal) {
    if (!t.ok) {
        std::println("{:<32} WRONG: a result of a timed round is not right (run the tests)", task);
        return false;
    }
    const bool ok = t.fresh && t.speedup() >= goal;
    std::println("{:<32} baseline {:8.2f} ms  yours {:8.2f} ms  speedup {:5.2f}x ±{:3.0f}%  goal {:4.2f}x  {}", task,
                 t.baseline * 1e3, t.yours * 1e3, t.speedup(), 100 * t.spread, goal,
                 ok ? "ok" : t.fresh ? "BELOW GOAL" : "NOT GRADED (same inputs every round)");
    return ok;
}

// Runs the benchmarks whose names match the first command-line argument at a
// task-name boundary (or all of them without an argument). Returns the exit
// code: 0 if all reached the goal.
struct Benchmarks {
    std::vector<std::pair<std::string_view, bool (*)()>> list;
    [[nodiscard]] int run(int argc, char** argv) const {
        const std::string_view only = argc > 1 ? argv[1] : "";
        auto matches = [only](std::string_view name) {
            if (only.empty()) return true;
            if (!name.starts_with(only)) return false;
            if (name.size() == only.size()) return true;
            const auto next = static_cast<unsigned char>(name[only.size()]);
            return !std::isalnum(next) && next != '_';
        };
        int failed = 0, ran = 0;
        const detail::SeedMode m = detail::seed_mode();
        std::println("{} threads (set OMP_NUM_THREADS to change), inputs: {}", threads(),
                     m.random ? "new in every round (TIRA_SEED=random)"
                              : m.base == 0 ? "the default ones (set TIRA_SEED to change)" : "TIRA_SEED=" + std::to_string(m.base));
        for (auto [name, f] : list)
            if (matches(name)) ++ran, failed += !f();
        if (ran == 0) std::println("no benchmark is called {}", only);
        return failed || ran == 0 ? EXIT_FAILURE : EXIT_SUCCESS;
    }
};

// Random numbers in [lo, hi] (for integers) or [lo, hi) (for floating-point)
// from a fixed seed, so every run sees the same data.
template <class T>
    requires((std::integral<T> && !std::same_as<std::remove_cv_t<T>, bool>) || std::floating_point<T>)
[[nodiscard]] std::vector<T> random_vector(std::size_t n, T lo, T hi, std::uint64_t seed = 1) {
    assert(lo <= hi);
    std::mt19937_64 rng(seed);
    std::vector<T> v(n);
    if constexpr (std::floating_point<T>) {
        std::uniform_real_distribution<T> dist(lo, hi);
        for (auto& x : v) x = dist(rng);
    } else {
        using DistInt = std::conditional_t<
            std::same_as<T, short> || std::same_as<T, int> || std::same_as<T, long> || std::same_as<T, long long> ||
                std::same_as<T, unsigned short> || std::same_as<T, unsigned int> ||
                std::same_as<T, unsigned long> || std::same_as<T, unsigned long long>,
            T,
            std::conditional_t<sizeof(T) <= sizeof(int),
                               std::conditional_t<std::is_signed_v<T>, int, unsigned>,
                               std::conditional_t<std::is_signed_v<T>, std::int64_t, std::uint64_t>>>;
        std::uniform_int_distribution<DistInt> dist(static_cast<DistInt>(lo), static_cast<DistInt>(hi));
        for (auto& x : v) x = static_cast<T>(dist(rng));
    }
    return v;
}

}  // namespace tira
