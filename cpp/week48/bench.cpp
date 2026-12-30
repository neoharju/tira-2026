// Speed goals for week 48. Run them with the preset gpu: ./w48_bench [task]
//
// There are three kinds of goals. The tasks 1 to 3 measure the time on this computer, and one GPU is enough for them. For the tasks 4, 5, 7 and
// 8, the benchmark counts the time of the messages in the model (gpus.hpp), for more GPUs than most computers have. These goals are the same on
// every computer. And if this computer has two different GPUs, the tasks 3, 6 and 7 also compare them with a single one.
#include <algorithm>
#include <bit>
#include <cmath>
#include <cstdint>
#include <cuda/algorithm>
#include <cuda/buffer>
#include <format>
#include <memory>
#include <numeric>
#include <print>
#include <random>
#include <string>
#include <vector>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w48;

namespace {

using Numbers = std::vector<std::uint32_t>;
using Buffers = std::vector<cuda::device_buffer<std::uint32_t>>;

constexpr std::size_t million = 1'000'000;

Numbers random_numbers(std::size_t n, std::uint64_t seed) { return tira::random_vector<std::uint32_t>(n, 0, ~0u, seed); }

// Two pinned arrays with n values each, one for the simple version and one for yours.
template <class T>
struct Pinned {
    cuda::stream stream{tira::gpu()};
    cuda::host_buffer<T> a, b;
    explicit Pinned(std::size_t n) : a(cuda::make_pinned_buffer<T>(stream, n, cuda::no_init)), b(cuda::make_pinned_buffer<T>(stream, n, cuda::no_init)) { stream.sync(); }
};

// An array on all GPUs of a list.
struct Arrays {
    Gpus& gpus;
    Buffers buffers;
    Parts parts;
    Arrays(Gpus& list, std::size_t n) : gpus(list) {
        for (int g = 0; g < gpus.size(); ++g) buffers.push_back(tira::gpu_buffer<std::uint32_t>(gpus[g].stream, n));
        for (auto& buffer : buffers) parts.push_back(buffer);
        gpus.sync();
    }
    void fill(const Numbers& values) {  // values.size() is n * gpus.size()
        for (std::size_t g = 0, n = values.size() / parts.size(); g < parts.size(); ++g) cuda::copy_bytes(gpus[static_cast<int>(g)].stream, span<const std::uint32_t>(values.data() + g * n, n), parts[g]);
        gpus.sync();
    }
    Numbers values() {
        Numbers all;
        for (std::size_t g = 0; g < parts.size(); ++g) {
            const Numbers part = tira::to_host(gpus[static_cast<int>(g)].stream, buffers[g]);
            all.insert(all.end(), part.begin(), part.end());
        }
        return all;
    }
};

// One line for a goal in the model.
bool report_model(std::string_view task, double baseline, double yours, double goal, bool right, std::string_view wrong = "the result is not right (run the tests)") {
    if (!right) {
        std::println("{:<32} WRONG: {}", task, wrong);
        return false;
    }
    const bool ok = baseline >= goal * yours;
    std::println("{:<32} baseline {:8.2f} ms  yours {:8.2f} ms  speedup {:5.2f}x in the model  goal {:4.2f}x  {}", task, baseline * 1e3, yours * 1e3, baseline / yours, goal, ok ? "ok" : "BELOW GOAL");
    return ok;
}

// The goals for two GPUs. Without them, there's a line that tells you why there's no goal.
bool two_gpus(std::string_view task) {
    if (cuda::devices.size() >= 2) return true;
    std::println("{:<32} no goal: this computer has only one GPU", task);
    return false;
}

// ---------------------------------------------------------------- Tasks 1 and 2: more data than memory

bool bench_process() {
    const std::size_t n = 64 << 20, part = 4 << 20;
    Pinned<float> data(n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            for (std::size_t i = 0; i < n; ++i) data.a.data()[i] = data.b.data()[i] = static_cast<float>((seed + i * 0x9e3779b9) % 1009);
        },
        [&] { baseline::process(tira::gpu(), data.a, part, long_work); }, [&] { process(tira::gpu(), data.b, part, long_work); }, [&] { return std::ranges::equal(data.a, data.b); }, 6, 481);
    return tira::report("task1 process", t, 2.0);  // provisional
}

bool bench_sort_large() {
    const std::size_t n = 20 * million, memory = 32 << 20;
    Pinned<std::uint32_t> keys(n), sorted(n);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            const Numbers values = random_numbers(n, seed);
            std::ranges::copy(values, keys.a.data());
            std::ranges::copy(values, keys.b.data());
        },
        [&] { baseline::sort_large(tira::gpu(), keys.a, sorted.a, memory); }, [&] { sort_large(tira::gpu(), keys.b, sorted.b, memory); }, [&] { return std::ranges::equal(sorted.a, sorted.b); }, 4, 482);
    return tira::report("task2 sort_large", t, 10.0);  // provisional
}

// ---------------------------------------------------------------- Task 3: a border

struct Plates {
    static constexpr std::size_t side = 1024;
    Gpus& gpus;
    std::vector<std::size_t> rows;

    Plate make(const std::vector<float>& whole) {
        Plate plate{side, rows, {}, {}};
        for (std::size_t g = 0, first = 0; g < rows.size(); first += rows[g++]) {
            const auto begin = whole.begin() + static_cast<std::ptrdiff_t>(first * side);
            const std::vector<float> part(begin, begin + static_cast<std::ptrdiff_t>((rows[g] + 2) * side));
            for (auto* list : {&plate.now, &plate.next}) list->push_back(tira::to_gpu(gpus[static_cast<int>(g)].stream, part));
        }
        return plate;
    }
    std::vector<float> values(Plate& plate) {
        std::vector<float> all;
        for (std::size_t g = 0; g < rows.size(); ++g) {
            const std::vector<float> part = tira::to_host(gpus[static_cast<int>(g)].stream, plate.now[g]);
            all.insert(all.end(), part.begin() + side, part.end() - side);
        }
        return all;
    }
};

bool bench_heat() {
    const std::size_t side = Plates::side;
    const auto random_plate = [&](std::uint64_t seed) {
        std::mt19937_64 rng(seed);
        std::uniform_real_distribution<float> dist(0.0f, 100.0f);
        std::vector<float> v((side + 2) * side);
        for (float& x : v) x = dist(rng);
        return v;
    };
    Gpus gpus(2), alone(1);
    Plates two{gpus, {side / 2, side / 2}}, one{alone, {side}};
    Plate a, b;
    auto t = tira::compare_fresh([&](std::uint64_t seed) { a = two.make(random_plate(seed)), b = two.make(random_plate(seed)); },
                                 [&] { baseline::heat(gpus, a, 500), gpus.sync(); }, [&] { heat(gpus, b, 500), gpus.sync(); }, [&] { return two.values(a) == two.values(b); }, 8, 483);
    bool ok = tira::report("task3 heat", t, 1.5);  // provisional
    if (!two_gpus("task3 heat on two GPUs")) return ok;
    t = tira::compare_fresh([&](std::uint64_t seed) { a = one.make(random_plate(seed)), b = two.make(random_plate(seed)); },
                            [&] { heat(alone, a, 500), alone.sync(); }, [&] { heat(gpus, b, 500), gpus.sync(); }, [&] { return one.values(a) == two.values(b); }, 8, 483);
    return ok & tira::report("task3 heat on two GPUs", t, 1.2);  // provisional, not measured
}

// ---------------------------------------------------------------- Tasks 4 and 5: broadcast and all-reduce, in the model

bool bench_broadcast() {
    const std::size_t n = million;
    Gpus gpus(16);
    Arrays data(gpus, n);
    double times[2] = {};
    bool right = true;
    for (const bool mine : {false, true}) {
        const Numbers values = random_numbers(16 * n, tira::round_seed(484, mine));
        data.fill(values);
        gpus.start_model(Link{});
        (mine ? broadcast : baseline::broadcast)(gpus, data.parts, 3);
        gpus.sync();
        times[mine] = gpus.model_seconds();
        const Numbers got = data.values();
        for (std::size_t i = 0; i < got.size(); ++i) right &= got[i] == values[3 * n + i % n];
    }
    return report_model("task4 broadcast, 16 GPUs", times[0], times[1], 3.7, right);
}

bool bench_all_reduce() {
    const std::size_t n = 8 * million;
    Gpus gpus(8);
    Arrays data(gpus, n);
    double times[2] = {};
    bool right = true, ring = true;
    for (const bool mine : {false, true}) {
        const Numbers values = random_numbers(8 * n, tira::round_seed(485, mine));
        data.fill(values);
        gpus.start_model(Link{});
        (mine ? all_reduce : baseline::all_reduce)(gpus, data.parts);
        gpus.sync();
        times[mine] = gpus.model_seconds();
        if (mine)
            for (const Copy& message : gpus.messages()) ring &= message.to == (message.from + 1) % 8;
        Numbers want(n);
        for (std::size_t i = 0; i < values.size(); ++i) want[i % n] += values[i];
        const Numbers got = data.values();
        for (std::size_t i = 0; i < got.size(); ++i) right &= got[i] == want[i % n];
    }
    if (right && !ring) return report_model("task5 all_reduce, 8 GPUs", times[0], times[1], 7.5, false, "a GPU sends a message to a GPU that isn't the next one");
    return report_model("task5 all_reduce, 8 GPUs", times[0], times[1], 7.5, right);
}

// ---------------------------------------------------------------- Task 6: NCCL

bool bench_kmeans() {
    if (!Communicators::available()) {
        std::println("{:<32} no goal: this computer has no NCCL (see cpp/README.md)", "task6 kmeans");
        return true;
    }
    if (!two_gpus("task6 kmeans on two GPUs")) return true;
    const std::size_t n = 40 * million;
    const int rounds = 10;
    Gpus gpus(2), alone(1);
    const Communicators both(gpus), single(alone);
    Arrays halves(gpus, n / 2), whole(alone, n), two(gpus, 64), one(alone, 64);
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Numbers pixels = random_numbers(n, seed), colours = random_numbers(64, seed + 1);
            for (Numbers* list : {&pixels, &colours})
                for (std::uint32_t& x : *list) x &= 0xffffff;
            halves.fill(pixels), whole.fill(pixels), one.fill(colours);
            colours.insert(colours.end(), colours.begin(), colours.begin() + 64);
            two.fill(colours);
        },
        [&] { kmeans(alone, single, whole.parts, one.parts, rounds), alone.sync(); }, [&] { kmeans(gpus, both, halves.parts, two.parts, rounds), gpus.sync(); },
        [&] {
            const Numbers a = one.values(), b = two.values();
            return std::ranges::equal(a, std::ranges::subrange(b.begin(), b.begin() + 64)) && std::ranges::equal(a, std::ranges::subrange(b.begin() + 64, b.end()));
        },
        6, 486);
    return tira::report("task6 kmeans on two GPUs", t, 1.7);  // provisional, not measured
}

// ---------------------------------------------------------------- Task 7: a sort on all GPUs

bool bench_sort_keys() {
    const std::size_t n = 4 * million;
    bool ok = true;
    {
        Gpus gpus(8);
        Arrays data(gpus, n);
        double times[2] = {};
        bool right = true;
        for (const bool mine : {false, true}) {
            Numbers values = random_numbers(8 * n, tira::round_seed(487, mine));
            data.fill(values);
            gpus.start_model(Link{});
            (mine ? sort_keys : baseline::sort_keys)(gpus, data.parts);
            gpus.sync();
            times[mine] = gpus.model_seconds();
            std::ranges::sort(values);
            right &= data.values() == values;
        }
        ok = report_model("task7 sort_keys, 8 GPUs", times[0], times[1], 13.0, right);
    }
    if (!two_gpus("task7 sort_keys on two GPUs")) return ok;
    Gpus gpus(2), alone(1);
    const std::size_t all = 100 * million;
    Arrays halves(gpus, all / 2), whole(alone, all);
    auto t = tira::compare_fresh([&](std::uint64_t seed) { const Numbers keys = random_numbers(all, seed); halves.fill(keys), whole.fill(keys); },
                                 [&] { sort_keys(alone, whole.parts), alone.sync(); }, [&] { sort_keys(gpus, halves.parts), gpus.sync(); }, [&] { return whole.values() == halves.values(); }, 6, 487);
    return ok & tira::report("task7 sort_keys on two GPUs", t, 1.1);  // provisional, not measured
}

// ---------------------------------------------------------------- Task 8: plans

// The fastest one of the three ways of the chapter, for p = 2^d GPUs. A chain can't have parts of a piece, so its real time is a little longer.
double best_seconds(int p, std::size_t bytes, Link link) {
    const double d = std::countr_zero(static_cast<unsigned>(p)), a = link.latency, mb = static_cast<double>(bytes) * link.seconds_per_byte;
    const double tree = d * (a + mb), chain = std::pow(std::sqrt((p - 2) * a) + std::sqrt(mb), 2) + (p == 2 ? a : 0), pieces = (d + p - 1) * a + 2 * mb * (p - 1) / p;
    return std::min({tree, std::max(chain, a + mb), pieces});
}

bool bench_plans() {
    double worst = 0;
    int worst_p = 0;
    std::size_t worst_bytes = 0;
    for (const Link link : {Link{}, Link{2e-6, 1 / 50e9}, Link{50e-6, 1 / 12e9}})
        for (int p = 2; p <= 64; p *= 2)
            for (std::size_t bytes = 1; bytes <= 1 << 30; bytes *= 4)
                if (const double ratio = plan_seconds(p, bytes, link, plan_broadcast(p, bytes, link)) / best_seconds(p, bytes, link); ratio > worst) worst = ratio, worst_p = p, worst_bytes = bytes;
    const bool ok = worst <= 1.02;
    std::println("{:<32} the worst of 288 plans ({} GPUs, {} bytes) takes {:.2f} times as long as the best way  goal: at most 1.02  {}", "task8 plan_broadcast", worst_p, worst_bytes, worst, ok ? "ok" : "BELOW GOAL");
    return ok;
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{
        {"task1", bench_process},
        {"task2", bench_sort_large},
        {"task3", bench_heat},
        {"task4", bench_broadcast},
        {"task5", bench_all_reduce},
        {"task6", bench_kmeans},
        {"task7", bench_sort_keys},
        {"task8", bench_plans},
    }}.run(argc, argv);
}
