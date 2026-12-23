// Speed goals for week 42. Run them with the preset gpu: ./w42_bench [task]
// The inputs and the results are in the memory of the GPU. The times have the launch of the kernels and the wait for
// their end, but not the copies of the inputs. (For the tasks 4 and 8, the simple version runs on the host.)
#include <random>

#include "gpu.hpp"
#include "tasks.hpp"
#include "tira.hpp"

using namespace w42;

namespace {

// Makes random values and copies them into the memory of the GPU. Each value goes through `change` first.
template <class T, class Change>
void fill(cuda::stream_ref stream, std::uint64_t seed, std::vector<T>& values, cuda::device_buffer<T>& gpu, Change change) {
    std::mt19937_64 rng(seed);
    for (std::size_t i = 0; i < values.size(); i += 2) {
        const std::uint64_t x = rng();
        values[i] = change(static_cast<std::uint32_t>(x));
        if (i + 1 < values.size()) values[i + 1] = change(static_cast<std::uint32_t>(x >> 32));
    }
    cuda::copy_bytes(stream, values, gpu);
    stream.sync();
}

const auto same = [](std::uint32_t x) { return x; };

bool bench_transpose() {
    cuda::stream stream{tira::gpu()};
    const int width = 6000, height = 5000;
    std::vector<std::uint32_t> values(static_cast<std::size_t>(width) * static_cast<std::size_t>(height));
    auto in = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    auto want = tira::gpu_buffer<std::uint32_t>(stream, values.size()), got = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    auto t = tira::compare_fresh([&](std::uint64_t seed) { fill(stream, seed, values, in, same); },
                                 [&] { baseline::transpose(stream, in, width, height, want), stream.sync(); },
                                 [&] { transpose(stream, in, width, height, got), stream.sync(); },
                                 [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 9, 422);
    return tira::report("task2 transpose", t, 1.5);  // provisional
}

bool bench_sum() {
    cuda::stream stream{tira::gpu()};
    std::vector<std::uint32_t> values(30'000'000);
    auto in = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    std::uint64_t want = 0, got = 0;
    auto t = tira::compare_fresh([&](std::uint64_t seed) { fill(stream, seed, values, in, same); },
                                 [&] { want = baseline::sum(stream, in); }, [&] { got = sum(stream, in); }, [&] { return got == want; }, 9, 423);
    return tira::report("task3 sum", t, 10.0);  // provisional
}

bool bench_best_sum() {
    cuda::stream stream{tira::gpu()};
    std::vector<std::int32_t> values(50'000'000);
    auto in = tira::gpu_buffer<std::int32_t>(stream, values.size());
    std::int64_t want = 0, got = 0;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {
            fill(stream, seed, values, in, [](std::uint32_t x) { return static_cast<std::int32_t>(x % 2001) - 1000; });
        },
        [&] { want = baseline::best_sum(values); }, [&] { got = best_sum(stream, in); }, [&] { return got == want; }, 9, 424);
    return tira::report("task4 best_sum (GPU / all cores)", t, 3.0);  // provisional
}

// One scan against another one, with 40 million values.
template <class Baseline, class Yours>
bool bench_scan(const char* name, Baseline baseline, Yours yours, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    std::vector<std::uint32_t> values(40'000'000);
    auto in = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    auto want = tira::gpu_buffer<std::uint32_t>(stream, values.size()), got = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    auto t = tira::compare_fresh([&](std::uint64_t seed) { fill(stream, seed, values, in, same); },
                                 [&] { baseline(stream, in, want), stream.sync(); }, [&] { yours(stream, in, got), stream.sync(); },
                                 [&] { return tira::to_host(stream, got) == tira::to_host(stream, want); }, 9, salt);
    return tira::report(name, t, goal);
}

bool bench_scan_in_steps() { return bench_scan("task5 scan", baseline::scan, scan, 425, 5.0); }  // provisional

// The library of NVIDIA also does the scan in one pass. You don't have to be faster, but you can get close to it.
bool bench_one_pass() { return bench_scan("task6 scan_in_one_pass (yours / CUB)", baseline::library_scan, scan_in_one_pass, 426, 0.7); }  // provisional

bool bench_filter() {
    cuda::stream stream{tira::gpu()};
    std::vector<std::uint32_t> values(40'000'000);
    auto in = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    auto want = tira::gpu_buffer<std::uint32_t>(stream, values.size()), got = tira::gpu_buffer<std::uint32_t>(stream, values.size());
    std::size_t want_size = 0, got_size = 0;
    auto t = tira::compare_fresh([&](std::uint64_t seed) { fill(stream, seed, values, in, same); },
                                 [&] { want_size = baseline::filter(stream, in, 1u << 30, want); },  // one value of four stays
                                 [&] { got_size = filter(stream, in, 1u << 30, got); },
                                 [&] {
                                     auto a = tira::to_host(stream, want), b = tira::to_host(stream, got);
                                     a.resize(want_size), b.resize(got_size);
                                     return a == b;
                                 },
                                 9, 427);
    return tira::report("task7 filter", t, 2.0);  // provisional
}

bool bench_depths() {
    cuda::stream stream{tira::gpu()};
    std::vector<char> text(100'000'000);
    auto in = tira::gpu_buffer<char>(stream, text.size());
    std::vector<std::int32_t> want(text.size());
    auto got = tira::gpu_buffer<std::int32_t>(stream, text.size());
    bool want_right = false, got_right = false;
    auto t = tira::compare_fresh(
        [&](std::uint64_t seed) {  // one character of four is a bracket
            std::mt19937_64 rng(seed);
            std::size_t open = 0;
            for (std::size_t i = 0; i < text.size(); ++i) {
                const std::uint64_t r = rng() % 8;
                const std::size_t left = text.size() - i;
                if (open >= left) text[i] = ')', --open;
                else if (r == 0 && open + 2 <= left) text[i] = '(', ++open;
                else if (r == 1 && open > 0) text[i] = ']', --open;
                else text[i] = 'x';
            }
            cuda::copy_bytes(stream, text, in);
            stream.sync();
        },
        [&] { want_right = baseline::depths(text, want); }, [&] { got_right = depths(stream, in, got), stream.sync(); },
        [&] { return want_right && got_right && tira::to_host(stream, got) == want; }, 9, 428);
    return tira::report("task8 depths (GPU / one core)", t, 5.0);  // provisional
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task2", bench_transpose},
                             {"task3", bench_sum},
                             {"task4", bench_best_sum},
                             {"task5", bench_scan_in_steps},
                             {"task6", bench_one_pass},
                             {"task7", bench_filter},
                             {"task8", bench_depths}}}
        .run(argc, argv);
}
