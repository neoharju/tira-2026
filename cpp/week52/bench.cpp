// Benchmarks for Week 52: Nanosecond Engineering & Tail-Latency Determinism.
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <memory>
#include <new>
#include <print>
#include <random>
#include <thread>
#include <vector>

#include "tasks.hpp"
#include "tira.hpp"

using namespace w52;

namespace {

double estimate_tsc_ghz() {
    const auto t0 = std::chrono::steady_clock::now();
    const std::uint64_t c0 = tira::asm_util::rdtsc_begin();
    std::this_thread::sleep_for(std::chrono::milliseconds(20));
    const std::uint64_t c1 = tira::asm_util::rdtsc_end();
    const auto t1 = std::chrono::steady_clock::now();
    const double ns = std::chrono::duration<double, std::nano>(t1 - t0).count();
    return static_cast<double>(c1 - c0) / ns;
}

bool bench_task1() {
    constexpr std::size_t iters = 10'000;
    const auto m = baseline::measure_spsc_mutex_pingpong(iters);
    const auto s_spin = measure_spsc_pingpong(WaitStrategy::Spin, iters, 0, 1);
    const auto s_pause = measure_spsc_pingpong(WaitStrategy::Pause, iters, 0, 1);
    const auto s_pref = measure_spsc_pingpong(WaitStrategy::PrefetchW, iters, 0, 1);
    const auto s_cldem = measure_spsc_pingpong(WaitStrategy::Cldemote, iters, 0, 1);
    const bool ok = (s_spin.checksum == m.checksum) && (s_pause.checksum == m.checksum) &&
                    (s_pref.checksum == m.checksum) && (s_cldem.checksum == m.checksum);
    std::println("{:<32} mutex p50={:6.0f} cyc | spin p50={:4.0f} p99={:4.0f} p99.9={:5.0f} | "
                 "pause p50={:4.0f} | prefetchw p50={:4.0f} | cldemote({}) p50={:4.0f}  {}",
                 "task1 spsc_ring", m.one_way_cycles.p50, s_spin.one_way_cycles.p50, s_spin.one_way_cycles.p99,
                 s_spin.one_way_cycles.p999, s_pause.one_way_cycles.p50, s_pref.one_way_cycles.p50,
                 s_cldem.used_hw_cldemote ? "hw" : "fallback", s_cldem.one_way_cycles.p50, ok ? "ok" : "WRONG");
    return ok;
}

bool bench_task2() {
    std::atomic<std::uint64_t> flag{0};
    constexpr std::uint64_t wait_cycles = 200'000;
    const auto r_busy = baseline::busy_wait_changed(flag, 0, wait_cycles);
    const auto r_wait = wait_until_changed(flag, 0, wait_cycles, true);
    const bool ok = r_busy.timed_out && r_wait.timed_out;
    std::println("{:<32} busy polls={:6} | waitpkg({}) polls={:6} (poll reduction {:.1f}x)  {}",
                 "task2 waitpkg", r_busy.polls, r_wait.used_waitpkg ? "hw" : "pause-fallback", r_wait.polls,
                 static_cast<double>(r_busy.polls) / static_cast<double>(std::max<std::uint64_t>(1, r_wait.polls)),
                 ok ? "ok" : "WRONG");
    return ok;
}

bool bench_task3() {
    constexpr std::size_t n = 400'000;
    std::vector<OrderEvent> events(n);
    TopOfBook want{}, got{};
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (std::size_t i = 0; i < n; ++i) {
                const std::uint64_t v = rng();
                events[i] = OrderEvent{
                    .price = 10'000 + static_cast<std::int64_t>(v % 12u),
                    .qty = 1 + static_cast<std::int64_t>((v >> 8) % 200u),
                    .side = static_cast<std::uint32_t>((v >> 24) & 1u),
                    .flags = static_cast<std::uint32_t>((v >> 28) & 1u),
                    .order_id = i + 1,
                };
            }
        },
        [&] {
            want = TopOfBook{};
            baseline::match_orders(want, events);
        },
        [&] {
            got = TopOfBook{};
            match_orders(got, events);
        },
        [&] { return got == want; }, 9, 523);
    return tira::report("task3 branchless_match", r, 1.5);
}

bool bench_task4() {
    // Realistic DDIO/L2-resident NIC RX burst (4096 frames = 128 KiB in + 128 KiB out)
    // repeated across 60 bursts so parser compute dominates rather than cold DRAM bandwidth.
    constexpr std::size_t n = 4'096;
    constexpr int bursts = 60;
    std::vector<ItchFrame> frames(n);
    std::vector<ParsedItch> want(n), got(n);
    std::size_t vw = 0, vg = 0;
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (std::size_t i = 0; i < n; ++i) {
                const std::uint64_t v = rng();
                frames[i] = encode_itch_frame('A', static_cast<std::uint8_t>(v & 1u), 0, 1'000'000ULL + i * 13ULL,
                                              static_cast<std::uint32_t>((v >> 4) & 0xFFFu),
                                              (v >> 16) & 0x000F'FFFF'FFFF'FFFFULL,
                                              static_cast<std::uint32_t>(10'000u + ((v >> 32) % 500u)),
                                              static_cast<std::uint32_t>(10u + ((v >> 44) % 1000u)));
            }
        },
        [&] {
            std::size_t s = 0;
            for (int b = 0; b < bursts; ++b) s += baseline::parse_itch_batch(frames, want);
            vw = s;
        },
        [&] {
            std::size_t s = 0;
            for (int b = 0; b < bursts; ++b) s += parse_itch_batch(frames, got);
            vg = s;
        },
        [&] { return vw == vg && got == want; }, 9, 524);
    const double ns_per_msg = (r.yours * 1e9) / static_cast<double>(n * bursts);
    std::println("{:<32} {:.2f} ns/msg (SIMD+BMI2)", "task4 itch_ns", ns_per_msg);
    return tira::report("task4 itch_parse", r, 3.0);
}

bool bench_task5() {
    std::vector<WarmingTick> ticks(4'096);
    for (std::size_t i = 0; i < ticks.size(); ++i) {
        ticks[i] = WarmingTick{
            .symbol = static_cast<std::uint32_t>((i * 29u) & 0xFFu),
            .delta = static_cast<std::int32_t>(i % 15u) - 7,
            .ref_px = 14'500 + static_cast<std::int64_t>((i * 17u) % 300u),
        };
    }
    const auto rep = run_warming_experiment(ticks, 0x5205ULL);
    const double degrade = rep.blanket_cycles.p99 / std::max(1.0, rep.warm_cycles.p99);
    const bool ok = rep.checksum != 0ULL && rep.blanket_cycles.p99 > rep.warm_cycles.p99 * 2.0 &&
                    rep.blanket_cycles.p99 > rep.surgical_cycles.p99 * 2.0;
    std::println("{:<32} warm p99={:4.0f} | surgical p99={:4.0f} | blanket(evicts L1/L2) p99={:5.0f} ({:.1f}x worse!) | cold(DRAM) p99={:5.0f} cyc  {}",
                 "task5 cache_warming", rep.warm_cycles.p99, rep.surgical_cycles.p99, rep.blanket_cycles.p99,
                 degrade, rep.cold_cycles.p99, ok ? "ok" : "WRONG");
    return ok;
}

bool bench_task6() {
    // 32 MiB audit ring (> 16 MiB LLC so temporal stores pay 2x DRAM RFO + dirty writeback)
    // written in 256 KiB bursts (exact L2 capacity) interleaved with a 16 KiB hot order-book walk.
    // Temporal stores evict the hot book from L1d & L2; vmovntdq bypasses L1d/L2/L3 completely!
    constexpr std::size_t ring_records = 524'288;  // 32 MiB audit ring (> 16 MiB LLC)
    constexpr std::size_t burst_records = 4'096;   // 256 KiB per burst (1 sfence per burst)
    constexpr std::size_t num_bursts = ring_records / burst_records;  // 128 bursts = full 32 MiB

    std::vector<AuditRecord> burst(burst_records);
    auto* dst_tmp = static_cast<AuditRecord*>(::operator new(ring_records * sizeof(AuditRecord), std::align_val_t{64}));
    auto* dst_nt = static_cast<AuditRecord*>(::operator new(ring_records * sizeof(AuditRecord), std::align_val_t{64}));
    std::uninitialized_value_construct_n(dst_tmp, ring_records);
    std::uninitialized_value_construct_n(dst_nt, ring_records);

    // 16 KiB hot order-book pointer-chase (256 cache lines): 4 cyc/hop in L1d vs ~40 cyc/hop in L3
    constexpr std::size_t hot_lines = 256;
    std::vector<std::uint64_t> hot_book(hot_lines * 8, 0);
    std::uint64_t hot_acc_b = 0, hot_acc_y = 0;

    const auto probe_hot = [&] {
        std::uint64_t idx = 0;
        std::uint64_t s = 0;
        for (std::size_t k = 0; k < hot_lines; ++k) {
            idx = hot_book[idx * 8];
            s += idx;
        }
        return s;
    };

    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            for (std::size_t i = 0; i < burst_records; ++i) {
                burst[i].seq = seed + i;
                burst[i].price = 10'000 + static_cast<std::int64_t>(i & 0xFFu);
                burst[i].qty = static_cast<std::int64_t>((i & 0x3Fu) + 1);
            }
            const std::size_t stride = 29;  // coprime to 256
            for (std::size_t k = 0; k < hot_lines; ++k) {
                hot_book[k * 8] = (k + stride) & (hot_lines - 1);
            }
        },
        [&] {
            std::uint64_t s = probe_hot();
            for (std::size_t b = 0; b < num_bursts; ++b) {
                baseline::write_audit_log_temporal(burst, dst_tmp + b * burst_records);
                s += probe_hot();
            }
            hot_acc_b = s;
        },
        [&] {
            std::uint64_t s = probe_hot();
            for (std::size_t b = 0; b < num_bursts; ++b) {
                write_audit_log_nt(burst, dst_nt + b * burst_records);
                s += probe_hot();
            }
            hot_acc_y = s;
        },
        [&] {
            return hot_acc_b == hot_acc_y && dst_nt[0] == dst_tmp[0] &&
                   dst_nt[ring_records - 1] == dst_tmp[ring_records - 1];
        },
        9, 526);

    ::operator delete(dst_tmp, std::align_val_t{64});
    ::operator delete(dst_nt, std::align_val_t{64});
    return tira::report("task6 nt_audit_log", r, 1.15);
}

bool bench_task7() {
    // 4,096 x 128-bit pairs (128 KiB total -> fits cleanly in 256 KiB L2) repeated 120x
    // (= 491,520 MACs) so ADX dual-carry ALU throughput is measured rather than DRAM bandwidth.
    constexpr std::size_t n = 4'096;
    constexpr int reps = 120;
    std::vector<U128> a(n), b(n);
    U256 want{}, got{};
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (std::size_t i = 0; i < n; ++i) {
                a[i] = U128{rng(), rng()};
                b[i] = U128{rng(), rng()};
            }
        },
        [&] {
            U256 acc{};
            for (int k = 0; k < reps; ++k) {
                const U256 v = baseline::mac_u128_to_u256(a, b);
                for (std::size_t w = 0; w < 4; ++w) acc.w[w] ^= v.w[w];
            }
            want = acc;
        },
        [&] {
            U256 acc{};
            for (int k = 0; k < reps; ++k) {
                const U256 v = mac_u128_to_u256(a, b);
                for (std::size_t w = 0; w < 4; ++w) acc.w[w] ^= v.w[w];
            }
            got = acc;
        },
        [&] { return got == want; }, 9, 527);
    return tira::report("task7 mulx_adx_mac", r, 1.8);
}

bool bench_task8() {
    constexpr std::size_t n = 40'000;
    const double ghz = estimate_tsc_ghz();
    std::vector<ItchFrame> feed(n);
    std::vector<OutgoingOrder> out_b(n), out_y(n);
    const RiskLimits limits{
        .max_abs_position = 50'000,
        .max_order_notional = 50'000'000,
        .min_price = 9'000,
        .max_price = 20'000,
        .kill_switch = 0,
    };
    T2TStats sb{}, sy{};
    auto r = tira::compare_fresh(
        [&](std::uint64_t seed) {
            std::mt19937_64 rng(seed);
            for (std::size_t i = 0; i < n; ++i) {
                const std::uint64_t v = rng();
                feed[i] = encode_itch_frame('A', static_cast<std::uint8_t>(v & 1u),
                                            static_cast<std::uint8_t>((v >> 2) & 1u), 1'000'000ULL + i * 25ULL,
                                            static_cast<std::uint32_t>((v >> 4) & 0xFFFu), i + 1,
                                            static_cast<std::uint32_t>(10'000u + ((v >> 16) % 12u)),
                                            static_cast<std::uint32_t>(20u + ((v >> 24) % 400u)));
            }
        },
        [&] { sb = baseline::run_tick_to_trade(feed, limits, out_b, nullptr, 0, false); },
        [&] { sy = run_tick_to_trade(feed, limits, out_y, nullptr, 0, false); },
        [&] { return sy.wire_hash == sb.wire_hash && sy.orders_sent == sb.orders_sent && sy.final_position == sb.final_position; },
        9, 528);

    // Also measure per-tick tail latency percentiles with rdtscp
    const auto tail = run_tick_to_trade(feed, limits, out_y, nullptr, 0, true);
    std::println("{:<32} p50={:5.1f} ns ({:4.0f} cyc) | p99={:5.1f} ns | p99.9={:6.1f} ns (TSC {:.2f} GHz)",
                 "task8 t2t_tail", tail.tick_cycles.p50 / ghz, tail.tick_cycles.p50,
                 tail.tick_cycles.p99 / ghz, tail.tick_cycles.p999 / ghz, ghz);
    return tira::report("task8 tick_to_trade", r, 2.0);
}

}  // namespace

int main(int argc, char** argv) {
    return tira::Benchmarks{{{"task1", bench_task1},
                             {"task2", bench_task2},
                             {"task3", bench_task3},
                             {"task4", bench_task4},
                             {"task5", bench_task5},
                             {"task6", bench_task6},
                             {"task7", bench_task7},
                             {"task8", bench_task8}}}
        .run(argc, argv);
}
