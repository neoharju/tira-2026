// Speed goals for task 5 of week 49. Run them with the preset gpu: ./w49_bench
// The state is in the memory of the GPU. The times have the launch of the kernels, the wait for their end, and the memory that a function makes for its
// own data.
#include <algorithm>
#include <cmath>
#include <string_view>
#include <vector>

#include "circuits.hpp"
#include "gpu.hpp"
#include "gpu_tasks.hpp"
#include "state.hpp"
#include "tira.hpp"

using namespace w49;

namespace {

template <class F, class B, class Y, class C>
tira::Timing compare_gpu_fresh(cuda::stream_ref stream, F&& fresh, B&& baseline, Y&& yours, C&& check, int rounds, std::uint64_t salt) {
    const auto l2 = static_cast<std::size_t>(stream.device().attribute(cuda::device_attributes::l2_cache_size));
    const std::size_t flush_bytes = std::max<std::size_t>(std::size_t{2} * l2, std::size_t{1} << 20);
    auto flush_buf = tira::gpu_buffer<std::uint8_t>(stream, flush_bytes);
    const auto flush_l2 = [&] {
        cuda::fill_bytes(stream, flush_buf, std::uint8_t{0});
        stream.sync();
    };
    std::vector<double> tb, ty;
    tira::Timing t;
    for (int r = -2; r < rounds; ++r) {
        fresh(tira::round_seed(salt, r));
        double b = 0, y = 0;
        if (r % 2 == 0) {
            flush_l2();
            b = tira::seconds(baseline);
            flush_l2();
            y = tira::seconds(yours);
        } else {
            flush_l2();
            y = tira::seconds(yours);
            flush_l2();
            b = tira::seconds(baseline);
        }
        if (!check()) {
            t.ok = false;
            return t;
        }
        if (r >= 0) tb.push_back(b), ty.push_back(y);
    }
    const auto percentile = [](std::vector<double> v, double p) {
        std::ranges::sort(v);
        const double at = p * static_cast<double>(v.size() - 1);
        const auto lo = static_cast<std::size_t>(at);
        const std::size_t hi = std::min(lo + 1, v.size() - 1);
        return v[lo] + (v[hi] - v[lo]) * (at - static_cast<double>(lo));
    };
    std::vector<double> ratios;
    ratios.reserve(tb.size());
    for (std::size_t i = 0; i < tb.size(); ++i) ratios.push_back(ty[i] > 0.0 ? tb[i] / ty[i] : 0.0);
    t.baseline = percentile(tb, 0.5);
    t.yours = percentile(ty, 0.5);
    t.ratio = percentile(ratios, 0.5);
    t.spread = t.ratio > 0.0 ? (percentile(ratios, 0.75) - percentile(ratios, 0.25)) / t.ratio : 0.0;
    t.fresh = true;
    return t;
}

// Both functions change the same state with 25 qubits (256 MB), and the circuit is a new one in each round.
template <class Baseline, class Yours, class MakeCircuit>
bool compare_circuits(std::string_view name, Baseline baseline, Yours yours, MakeCircuit make_circuit, int rounds, std::uint64_t salt, double goal) {
    cuda::stream stream{tira::gpu()};
    std::vector<Amplitude> start(bit(25), {0.000172633f, 0});  // 1 / sqrt(2^25)
    auto want = tira::to_gpu(stream, start), got = tira::to_gpu(stream, start);
    Circuit circuit;
    auto t = compare_gpu_fresh(
        stream, [&](std::uint64_t seed) { circuit = make_circuit(seed); }, [&] { baseline(stream, want, circuit), stream.sync(); },
        [&] { yours(stream, got, circuit), stream.sync(); },
        [&] {
            const std::vector<Amplitude> a = tira::to_host(stream, want), b = tira::to_host(stream, got);
            double sum = 0;
#pragma omp parallel for reduction(+ : sum)
            for (std::size_t i = 0; i < a.size(); ++i) sum += double{probability(a[i] - b[i])};
            return std::sqrt(sum) < 1e-2;
        },
        rounds, salt);
    return tira::report(name, t, goal);
}

bool bench_gates() {
    const auto one_by_one = [](auto function) {
        return [function](cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Circuit& circuit) {
            for (const Gate& gate : circuit) function(stream, state, gate);
        };
    };
    const auto circuit = [](std::uint64_t seed) {
        Circuit gates;
        for (int target = 0; target < 25; ++target) gates.push_back({random_matrix(seed + static_cast<std::uint64_t>(target)), target});
        return gates;
    };
    const auto simple = [](cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Gate& gate) { baseline::apply(stream, state, gate); };
    const auto yours = [](cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Gate& gate) { apply(stream, state, gate); };
    return compare_circuits("task5 apply, 25 qubits", one_by_one(simple), one_by_one(yours), circuit, 8, 4951, 1.5);  // provisional
}

bool bench_circuit() {
    const auto simple = [](cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Circuit& circuit) { baseline::run(stream, state, circuit); };
    const auto yours = [](cuda::stream_ref stream, cuda::std::span<Amplitude> state, const Circuit& circuit) { run(stream, state, circuit); };
    return compare_circuits("task5 run, 25 qubits, 280 gates", simple, yours, [](std::uint64_t seed) { return grid_circuit(5, 5, 8, seed); }, 6, 4952, 8.0);  // provisional
}

bool both() {
    const bool gates = bench_gates();
    return bench_circuit() && gates;
}

}  // namespace

int main(int argc, char** argv) { return tira::Benchmarks{{{"task5", both}}}.run(argc, argv); }
