// Speed goals for week 37. Run in the release build: ./w37_bench [task]
// Task 8 uses OMP_NUM_THREADS threads (the grader uses 4).
// The goals are provisional: they come from an estimate, not from a measurement.
// Calibrate them on the course machine (cpp/CALIBRATION.md).
#include <algorithm>
#include <charconv>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "tasks.hpp"
#include "tira.hpp"

using namespace w37;

namespace {

std::string_view text_of(const Column& c, std::size_t i) {
    return std::string_view(c.text).substr(c.fields[i].begin, c.fields[i].end - c.fields[i].begin);
}

// Tasks 1 to 3 read texts of 4 MB. They fit in the L3 cache, so the program waits
// for the computation and not for the memory.
bool bench_csv() {
    std::string text;
    std::vector<std::uint32_t> a, b;
    CsvIndex ra{}, rb{};
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            text = make_orders(72'000, seed);
            a.assign(text.size(), 0);
            b.assign(text.size(), 0);
        },
        [&] { ra = baseline::csv_index(text, false, a); }, [&] { rb = csv_index(text, false, b); },
        [&] { return ra == rb && std::equal(a.begin(), a.begin() + static_cast<std::ptrdiff_t>(ra.separators), b.begin()); }, 9, 371);
    return tira::report("task1 csv_index, 4 MB", r, 3.5);  // provisional
}

bool bench_strings() {
    std::string json;
    std::vector<std::uint64_t> a, b;
    bool ra = false, rb = false;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            json = make_json(28'000, seed);
            a.assign((json.size() + 63) / 64, 0);
            b.assign((json.size() + 63) / 64, 0);
        },
        [&] { ra = baseline::string_mask(json, a); }, [&] { rb = string_mask(json, b); }, [&] { return ra && rb && a == b; }, 9, 372);
    return tira::report("task2 string_mask, 4 MB", r, 5.0);  // provisional
}

bool bench_json() {
    std::string json;
    std::vector<std::uint32_t> a, b;
    std::optional<std::size_t> ra, rb;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            json = make_json(28'000, seed);
            a.assign(json.size(), 0);
            b.assign(json.size(), 0);
        },
        [&] { ra = baseline::json_index(json, a); }, [&] { rb = json_index(json, b); },
        [&] { return ra && ra == rb && std::equal(a.begin(), a.begin() + static_cast<std::ptrdiff_t>(*ra), b.begin()); }, 9, 373);
    return tira::report("task3 json_index, 4 MB", r, 3.0);  // provisional
}

bool bench_integers() {
    constexpr std::size_t n = std::size_t{1} << 18;
    constexpr int passes = 4;
    Column c;
    std::vector<std::uint64_t> a(n), b(n);
    bool ok_a = false, ok_b = false;
    const auto run = [&](auto parse, std::vector<std::uint64_t>& out) {
        bool ok = true;
        for (int p = 0; p < passes; ++p) ok &= parse(c.text, c.fields, out);
        return ok;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            c = make_integers(n, seed);
            std::ranges::fill(a, 0);
            std::ranges::fill(b, 0);
        },
        [&] { ok_a = run(baseline::parse_integers, a); }, [&] { ok_b = run(parse_integers, b); }, [&] { return ok_a && ok_b && a == b; }, 9, 374);
    return tira::report("task4 parse_integers, 256 K", r, 2.0);  // provisional
}

bool bench_doubles() {
    constexpr std::size_t n = std::size_t{1} << 18;
    Column c;
    std::vector<double> a(n), b(n);
    bool ok_a = false, ok_b = false;
    const auto run = [&](auto parse, std::vector<double>& out) {
        bool ok = true;
        for (std::size_t i = 0; i < n; ++i) ok &= parse(text_of(c, i), out[i]);
        return ok;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            c = make_doubles(n, seed);
            std::ranges::fill(a, 0.0);
            std::ranges::fill(b, 0.0);
        },
        [&] { ok_a = run(baseline::parse_double, a); }, [&] { ok_b = run(parse_double, b); }, [&] { return ok_a && ok_b && a == b; }, 9, 375);
    const bool reached = tira::report("task5 parse_double, 256 K", r, 3.0);  // provisional

    // The same method in the library of GCC, on the last numbers (no goal).
    const auto library = [](std::string_view s, double& value) { return std::from_chars(s.data(), s.data() + s.size(), value).ec == std::errc(); };
    bool same = false;
    const double seconds = tira::seconds([&] { same = run(library, a); });
    std::println("      std::from_chars reads the last {} numbers in {:.2f} ms (no goal){}", n, seconds * 1e3, same && a == b ? "" : ", other results!");
    return reached;
}

// Tasks 6 and 7 decode small blocks into the same 16 KB again and again, as a
// database does it: a block of a column is decoded, used, and forgotten.
constexpr std::size_t block_size = 4096, blocks = 64;

bool bench_unpack() {
    constexpr int passes = 16;
    struct Packed {
        std::vector<std::uint8_t> bytes;
        unsigned bits;
        std::uint32_t reference;
    };
    std::vector<Packed> input(blocks);
    std::vector<std::uint32_t> out(block_size);
    std::uint64_t check_a = 0, check_b = 0;
    // Each value goes into the last value of the prefix sum. The other value shows if the order is right.
    const auto run = [&](auto unpack_fn, auto prefix_sum_fn) {
        std::uint64_t check = 0;
        for (int p = 0; p < passes; ++p) {
            for (std::size_t i = 0; i < blocks; ++i) {
                check += !unpack_fn(input[i].bytes, input[i].bits, input[i].reference, out);
                prefix_sum_fn(out, static_cast<std::uint32_t>(p));
                check = check * 31 + out.back() + out[(i * 641 + static_cast<std::size_t>(p) * 97) % block_size];
            }
        }
        return check;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            std::vector<std::uint32_t> values(block_size);
            for (std::size_t i = 0; i < blocks; ++i) {
                input[i].bits = 2 + static_cast<unsigned>(i % 16);  // the gaps of a sorted column: 2 to 17 bits
                input[i].reference = static_cast<std::uint32_t>(rng.below(1000));
                for (auto& v : values) v = static_cast<std::uint32_t>(rng.below(std::uint64_t{1} << input[i].bits));
                input[i].bytes = pack(values, input[i].bits);
            }
        },
        [&] { check_a = run(baseline::unpack, baseline::prefix_sum); }, [&] { check_b = run(unpack, prefix_sum); }, [&] { return check_a == check_b; }, 9, 376);
    return tira::report("task6 unpack + prefix_sum", r, 3.0);  // provisional
}

bool bench_svb() {
    constexpr int passes = 16;
    std::vector<std::vector<std::uint8_t>> input(blocks);
    std::vector<std::uint32_t> out(block_size);
    std::uint64_t check_a = 0, check_b = 0;
    const auto run = [&](auto decode) {
        std::uint64_t check = 0;
        for (int p = 0; p < passes; ++p) {
            for (std::size_t i = 0; i < blocks; ++i) {
                check = check * 31 + decode(input[i], out).value_or(0);
                check += out.back() + out[(i * 641 + static_cast<std::size_t>(p) * 97) % block_size];
            }
        }
        return check;
    };
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            Random rng(seed);
            std::vector<std::uint32_t> values(block_size);
            for (auto& block : input) {
                for (auto& v : values) v = static_cast<std::uint32_t>(rng() >> (32 + rng.below(32)));  // 1 to 32 bits, all equally often
                block = svb_encode(values);
            }
        },
        [&] { check_a = run(baseline::svb_decode); }, [&] { check_b = run(svb_decode); }, [&] { return check_a == check_b; }, 9, 377);
    return tira::report("task7 svb_decode", r, 3.0);  // provisional
}

bool bench_table() {
    std::string text;
    Orders a, b;
    bool ok_a = false, ok_b = false;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) { text = make_orders(1'000'000, seed); }, [&] { ok_a = baseline::parse_orders(text, a); },
        [&] { ok_b = parse_orders(text, b); },
        [&] {
            if (!ok_a || !ok_b || a.rows() != b.rows()) return false;
            for (std::size_t i = 0; i < a.rows(); ++i)
                if (a.id[i] != b.id[i] || a.note[i].begin != b.note[i].begin || a.note[i].end != b.note[i].end || a.price[i] != b.price[i]) return false;
            return true;
        },
        7, 378);
    return tira::report("task8 parse_orders, 1 M rows", r, 2.5);  // provisional
}

}  // namespace

int main(int argc, char** argv) {
    tira::Benchmarks b{{{"task1", bench_csv},
                        {"task2", bench_strings},
                        {"task3", bench_json},
                        {"task4", bench_integers},
                        {"task5", bench_doubles},
                        {"task6", bench_unpack},
                        {"task7", bench_svb},
                        {"task8", bench_table}}};
    return b.run(argc, argv);
}
