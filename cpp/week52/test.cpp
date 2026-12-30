// Tests for Week 52: Nanosecond Engineering (HFT Assembly & Tail-Latency Determinism).
#include <doctest/doctest.h>

#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <memory>
#include <new>
#include <random>
#include <thread>
#include <vector>

#include "tasks.hpp"

using namespace w52;

namespace {

struct AlignedAuditBuffer {
    AuditRecord* ptr = nullptr;
    std::size_t count = 0;

    explicit AlignedAuditBuffer(std::size_t n) : count(n) {
        if (n > 0) {
            ptr = static_cast<AuditRecord*>(::operator new(n * sizeof(AuditRecord), std::align_val_t{64}));
            std::uninitialized_value_construct_n(ptr, n);
        }
    }
    ~AlignedAuditBuffer() {
        if (ptr != nullptr) {
            ::operator delete(ptr, std::align_val_t{64});
        }
    }
    AlignedAuditBuffer(const AlignedAuditBuffer&) = delete;
    AlignedAuditBuffer& operator=(const AlignedAuditBuffer&) = delete;
};

std::vector<OrderEvent> make_random_orders(std::size_t n, std::uint64_t seed) {
    std::mt19937_64 rng(seed);
    std::vector<OrderEvent> out;
    out.reserve(n);
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint64_t r = rng();
        const std::int64_t px = 10'000 + static_cast<std::int64_t>(r % 16u);
        const std::int64_t qty = 1 + static_cast<std::int64_t>((r >> 8) % 250u);
        const std::uint32_t side = static_cast<std::uint32_t>((r >> 24) & 1u);
        const std::uint32_t flags = static_cast<std::uint32_t>(((r >> 28) % 4u) == 0u ? 1u : 0u);
        out.push_back(OrderEvent{.price = px, .qty = qty, .side = side, .flags = flags, .order_id = i + 1});
    }
    return out;
}

std::vector<ItchFrame> make_random_itch_feed(std::size_t n, std::uint64_t seed, bool inject_invalid = false) {
    std::mt19937_64 rng(seed);
    std::vector<ItchFrame> frames;
    frames.reserve(n);
    for (std::size_t i = 0; i < n; ++i) {
        const std::uint64_t r = rng();
        const auto msg_type = static_cast<std::uint8_t>('A' + (r % 4u));
        const auto side = static_cast<std::uint8_t>((r >> 4) & 1u);
        const auto flags = static_cast<std::uint8_t>(((r >> 8) % 5u) == 0u ? 1u : 0u);
        const std::uint64_t ts = 1'000'000'000ULL + i * 37ULL + (r & 0xFFULL);
        const auto venue = static_cast<std::uint32_t>((r >> 16) & 0xFFFu);  // 12 bits (matches kVenuePextMask)
        const std::uint64_t seq = (r >> 28) & 0x000F'FFFF'FFFF'FFFFULL;      // <= 52 bits
        const auto px = static_cast<std::uint32_t>(10'000u + ((r >> 32) % 32u));
        const auto qty = static_cast<std::uint32_t>(10u + ((r >> 40) % 500u));
        ItchFrame f = encode_itch_frame(msg_type, side, flags, ts, venue, seq, px, qty);
        if (inject_invalid && (i % 19u) == 7u) {
            f.raw[16 + (i % 16u)] = static_cast<std::uint8_t>('X');
        }
        frames.push_back(f);
    }
    return frames;
}

}  // namespace

TEST_CASE("task1: SPSC ring ping-pong matches checksum across all wait strategies") {
    constexpr std::size_t iters = 1'000;
    const auto base = baseline::measure_spsc_mutex_pingpong(iters);
    const auto r_spin = measure_spsc_pingpong(WaitStrategy::Spin, iters);
    const auto r_pause = measure_spsc_pingpong(WaitStrategy::Pause, iters);
    const auto r_pref = measure_spsc_pingpong(WaitStrategy::PrefetchW, iters);
    const auto r_cldem = measure_spsc_pingpong(WaitStrategy::Cldemote, iters);

    CHECK(r_spin.checksum == base.checksum);
    CHECK(r_pause.checksum == base.checksum);
    CHECK(r_pref.checksum == base.checksum);
    CHECK(r_cldem.checksum == base.checksum);
    CHECK(r_spin.one_way_cycles.p50 > 0.0);
    CHECK(r_spin.one_way_cycles.p99 >= r_spin.one_way_cycles.p50);
    CHECK(r_cldem.used_hw_cldemote == tira::asm_util::has_cldemote());
}

TEST_CASE("task2: WAITPKG umonitor/umwait/tpause wakes on store and respects timeout") {
    std::atomic<std::uint64_t> flag{10};

    // Case 1: already changed before wait
    const auto immediate = wait_until_changed(flag, 9, 10'000'000, true);
    CHECK_FALSE(immediate.timed_out);
    CHECK(immediate.value == 10);
    CHECK(immediate.polls >= 1);
    CHECK(immediate.used_waitpkg == tira::asm_util::has_waitpkg());

    // Case 2: expires cleanly when unchanged
    const auto expired = wait_until_changed(flag, 10, 50'000, false);
    CHECK(expired.timed_out);
    CHECK(expired.value == 10);

    // Case 3: wakes promptly when peer thread writes to flag
    std::jthread writer([&] {
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
        flag.store(42, std::memory_order_release);
    });
    const auto woken = wait_until_changed(flag, 10, 2'000'000'000ULL, true);
    CHECK_FALSE(woken.timed_out);
    CHECK(woken.value == 42);

    // Case 4: timed_pause_cycles elapses at least requested cycles
    const std::uint64_t t0 = tira::asm_util::rdtsc_begin();
    const bool used_hw = timed_pause_cycles(20'000, true);
    const std::uint64_t t1 = tira::asm_util::rdtsc_end();
    CHECK(used_hw == tira::asm_util::has_waitpkg());
    CHECK(t1 - t0 >= 20'000);
}

TEST_CASE("task3: branchless .S order matcher matches C++ baseline bit-for-bit") {
    SUBCASE("empty and directed corner cases") {
        TopOfBook got{}, want{};
        const std::vector<OrderEvent> events = {
            // Seed empty book with GTC bid and ask
            {.price = 100, .qty = 50, .side = 0, .flags = 0, .order_id = 1},
            {.price = 105, .qty = 40, .side = 1, .flags = 0, .order_id = 2},
            // Join existing bid and ask
            {.price = 100, .qty = 25, .side = 0, .flags = 0, .order_id = 3},
            {.price = 105, .qty = 10, .side = 1, .flags = 0, .order_id = 4},
            // Worse-than-BBO GTC orders (ignored by top-of-book)
            {.price = 99, .qty = 100, .side = 0, .flags = 0, .order_id = 5},
            {.price = 106, .qty = 100, .side = 1, .flags = 0, .order_id = 6},
            // Partial fill on ask via IOC buy
            {.price = 105, .qty = 20, .side = 0, .flags = 1, .order_id = 7},
            // Sweep ask completely with IOC buy (remainder cancelled)
            {.price = 107, .qty = 100, .side = 0, .flags = 1, .order_id = 8},
            // Improve bid on empty ask side
            {.price = 102, .qty = 30, .side = 0, .flags = 0, .order_id = 9},
            // Sweep bid completely with GTC sell (remainder rests as new best ask)
            {.price = 101, .qty = 80, .side = 1, .flags = 0, .order_id = 10},
            // Sweep ask completely with GTC buy (remainder rests as new best bid)
            {.price = 101, .qty = 90, .side = 0, .flags = 0, .order_id = 11},
        };
        match_orders(got, events);
        baseline::match_orders(want, events);
        CHECK(got == want);
        CHECK(got.filled_trades == 4);
        CHECK(got.filled_qty == 130);
    }

    SUBCASE("adversarial random order flow (50,000 events)") {
        const auto events = make_random_orders(50'000, 0x52C0FFEEULL);
        TopOfBook got{}, want{};
        match_orders(got, events);
        baseline::match_orders(want, events);
        CHECK(got == want);
        CHECK(got.filled_trades > 10'000);
    }
}

TEST_CASE("task4: AVX2 + BMI2 ITCH/SBE parser matches scalar baseline across odd/even/invalid frames") {
    for (const std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{7}, std::size_t{1025}}) {
        const auto frames = make_random_itch_feed(n, 0x17C4ULL + n, true);
        std::vector<ParsedItch> got(n), want(n);
        const std::size_t got_valid = parse_itch_batch(frames, got);
        const std::size_t want_valid = baseline::parse_itch_batch(frames, want);
        CHECK(got_valid == want_valid);
        CHECK(got == want);
    }

    // Boundary ASCII digits: '0'-1 ('/') and '9'+1 (':') must be rejected
    ItchFrame f_low = encode_itch_frame('A', 0, 0, 12345, 7, 99, 12345678, 87654321);
    ItchFrame f_high = f_low;
    f_low.raw[16] = '/';
    f_high.raw[31] = ':';
    std::array<ItchFrame, 2> bad_frames{f_low, f_high};
    std::array<ParsedItch, 2> out{};
    CHECK(parse_itch_batch(bad_frames, out) == 0);
    CHECK(out[0].valid == 0);
    CHECK(out[1].valid == 0);
}

TEST_CASE("task5: cache-warming experiment yields bit-exact signal across all warming modes") {
    std::vector<WarmingTick> ticks;
    ticks.reserve(512);
    for (std::uint32_t i = 0; i < 512; ++i) {
        ticks.push_back(WarmingTick{
            .symbol = (i * 29u) & 0xFFu,
            .delta = static_cast<std::int32_t>((i % 17u)) - 8,
            .ref_px = 14'000 + static_cast<std::int64_t>((i * 11u) % 200u),
        });
    }
    const auto rep = run_warming_experiment(ticks, 0x5205ULL);
    CHECK(rep.checksum != 0ULL);
    CHECK(rep.warm_cycles.p50 > 0.0);
    CHECK(rep.cold_cycles.p50 > 0.0);
    CHECK(rep.blanket_cycles.p50 > 0.0);
    CHECK(rep.surgical_cycles.p50 > 0.0);
}

TEST_CASE("task6: non-temporal streaming audit log writes exact 64-byte records") {
    for (const std::size_t count : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{3}, std::size_t{257}}) {
        std::vector<AuditRecord> src(count);
        for (std::size_t i = 0; i < count; ++i) {
            src[i] = AuditRecord{
                .seq = i + 1,
                .timestamp_ns = 100'000ULL + i * 19ULL,
                .price = 10'000 + static_cast<std::int64_t>(i),
                .qty = 50 + static_cast<std::int64_t>(i % 100),
                .position = static_cast<std::int64_t>(i) * 3 - 500,
                .venue_id = static_cast<std::uint32_t>(i & 0xFu),
                .status = 1u,
                .order_id = 9000ULL + i,
                .checksum = 0xDEADBEEF00000000ULL ^ i,
            };
        }
        AlignedAuditBuffer dst_nt(count);
        AlignedAuditBuffer dst_tmp(count);
        write_audit_log_nt(src, dst_nt.ptr);
        baseline::write_audit_log_temporal(src, dst_tmp.ptr);
        for (std::size_t i = 0; i < count; ++i) {
            CHECK(dst_nt.ptr[i] == src[i]);
            CHECK(dst_nt.ptr[i] == dst_tmp.ptr[i]);
        }
    }

    // Single-record append
    AlignedAuditBuffer single(1);
    const AuditRecord rec{.seq = 777, .timestamp_ns = 999, .price = 12345, .qty = 88, .position = -40,
                          .venue_id = 3, .status = 2, .order_id = 55, .checksum = 0xCAFEBABEULL};
    append_audit_record_nt(rec, single.ptr);
    CHECK(single.ptr[0] == rec);
}

TEST_CASE("task7: dual carry-chain mulx/adcx/adox 256-bit MAC matches schoolbook baseline") {
    SUBCASE("maximum-carry saturation stress") {
        constexpr std::uint64_t kMax = ~std::uint64_t{0};
        const std::vector<U128> a(17, U128{kMax, kMax});
        const std::vector<U128> b(17, U128{kMax, kMax});
        CHECK(mac_u128_to_u256(a, b) == baseline::mac_u128_to_u256(a, b));
    }

    SUBCASE("random 128-bit pairs") {
        std::mt19937_64 rng(0xAD7752ULL);
        for (const std::size_t n : {std::size_t{0}, std::size_t{1}, std::size_t{2}, std::size_t{63}, std::size_t{4096}}) {
            std::vector<U128> a(n), b(n);
            for (std::size_t i = 0; i < n; ++i) {
                a[i] = U128{rng(), rng()};
                b[i] = U128{rng(), rng()};
            }
            CHECK(mac_u128_to_u256(a, b) == baseline::mac_u128_to_u256(a, b));
        }
    }
}

TEST_CASE("task8: tick-to-trade pipeline matches baseline bit-for-bit including cold risk breaches") {
    const auto feed = make_random_itch_feed(4'096, 0x727252ULL, true);
    const RiskLimits limits{
        .max_abs_position = 500,
        .max_order_notional = 1'010'000,
        .min_price = 10'002,
        .max_price = 10'030,
        .kill_switch = 0,
    };

    std::vector<OutgoingOrder> out_fast(4'096), out_base(4'096);
    AlignedAuditBuffer audit_fast(256), audit_base(256);

    const auto s_fast = run_tick_to_trade(feed, limits, out_fast, audit_fast.ptr, 255, true);
    const auto s_base = baseline::run_tick_to_trade(feed, limits, out_base, audit_base.ptr, 255, false);

    CHECK(s_fast.ticks_processed == s_base.ticks_processed);
    CHECK(s_fast.orders_sent == s_base.orders_sent);
    CHECK(s_fast.risk_rejects == s_base.risk_rejects);
    CHECK(s_fast.final_position == s_base.final_position);
    CHECK(s_fast.wire_hash == s_base.wire_hash);
    CHECK(s_fast.orders_sent > 0);
    CHECK(s_fast.risk_rejects > 0);
    CHECK(s_fast.tick_cycles.p50 > 0.0);

    for (std::size_t i = 0; i < s_fast.orders_sent; ++i) {
        CHECK(out_fast[i] == out_base[i]);
    }
    for (std::size_t i = 0; i < 256; ++i) {
        CHECK(audit_fast.ptr[i] == audit_base.ptr[i]);
    }

    // Kill-switch test: cold risk branch rejects every signal
    RiskLimits killed = limits;
    killed.kill_switch = 1;
    const auto s_killed = run_tick_to_trade(feed, killed, out_fast, nullptr, 0, false);
    CHECK(s_killed.orders_sent == 0);
    CHECK(s_killed.risk_rejects > 0);
}
