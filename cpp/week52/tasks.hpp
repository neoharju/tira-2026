// Week 52: Nanosecond Engineering — 2026 HFT Assembly & Tail-Latency Determinism.
// Public interfaces for all 8 tasks and their reference baselines.
#pragma once

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <limits>
#include <span>
#include <vector>

#include "asm_bench.hpp"

namespace w52 {

inline constexpr std::size_t kCacheLine = 64;
inline constexpr std::int64_t kEmptyAskPrice = std::numeric_limits<std::int64_t>::max() / 4;
inline constexpr std::int64_t kEmptyBidPrice = 0;

// ---------------------------------------------------------------- Task 1: SPSC ring + cldemote

enum class WaitStrategy : std::uint8_t {
    Spin = 0,
    Pause = 1,
    PrefetchW = 2,
    Cldemote = 3,
};

struct SpscLatencyResult {
    tira::asm_util::Percentiles one_way_cycles{};
    std::uint64_t checksum = 0;
    bool used_hw_cldemote = false;
};

SpscLatencyResult measure_spsc_pingpong(WaitStrategy strategy, std::size_t iters, int cpu_a = -1, int cpu_b = -1);

// ---------------------------------------------------------------- Task 2: WAITPKG (umonitor/umwait/tpause)

struct WaitResult {
    std::uint64_t value = 0;
    bool timed_out = false;
    bool used_waitpkg = false;
    std::uint64_t polls = 0;
};

WaitResult wait_until_changed(const std::atomic<std::uint64_t>& flag, std::uint64_t expected,
                              std::uint64_t max_cycles, bool c01_fast = true);

// Sleeps/pauses for at least `cycles` TSC ticks using tpause when available, or pause fallback.
// Returns true if hardware WAITPKG tpause was executed.
bool timed_pause_cycles(std::uint64_t cycles, bool c01_fast = true);

// ---------------------------------------------------------------- Task 3: Branchless top-of-book matcher

struct alignas(32) OrderEvent {
    std::int64_t price = 0;       // offset 0
    std::int64_t qty = 0;         // offset 8 (> 0)
    std::uint32_t side = 0;       // offset 16 (0 = Buy, 1 = Sell)
    std::uint32_t flags = 0;      // offset 20 (bit 0 = IOC, 0 = GTC)
    std::uint64_t order_id = 0;   // offset 24
};
static_assert(sizeof(OrderEvent) == 32);
static_assert(offsetof(OrderEvent, price) == 0);
static_assert(offsetof(OrderEvent, qty) == 8);
static_assert(offsetof(OrderEvent, side) == 16);
static_assert(offsetof(OrderEvent, flags) == 20);
static_assert(offsetof(OrderEvent, order_id) == 24);

struct alignas(64) TopOfBook {
    std::int64_t best_bid_px = kEmptyBidPrice;  // offset 0
    std::int64_t best_bid_qty = 0;              // offset 8
    std::int64_t best_ask_px = kEmptyAskPrice;  // offset 16
    std::int64_t best_ask_qty = 0;              // offset 24
    std::int64_t filled_qty = 0;                // offset 32
    std::int64_t filled_trades = 0;             // offset 40
    std::int64_t filled_value = 0;              // offset 48
    std::int64_t rested_orders = 0;             // offset 56
    friend bool operator==(const TopOfBook&, const TopOfBook&) = default;
};
static_assert(sizeof(TopOfBook) == 64);
static_assert(offsetof(TopOfBook, best_bid_px) == 0);
static_assert(offsetof(TopOfBook, best_bid_qty) == 8);
static_assert(offsetof(TopOfBook, best_ask_px) == 16);
static_assert(offsetof(TopOfBook, best_ask_qty) == 24);
static_assert(offsetof(TopOfBook, filled_qty) == 32);
static_assert(offsetof(TopOfBook, filled_trades) == 40);
static_assert(offsetof(TopOfBook, filled_value) == 48);
static_assert(offsetof(TopOfBook, rested_orders) == 56);

void match_orders(TopOfBook& book, std::span<const OrderEvent> events);

// ---------------------------------------------------------------- Task 4: Zero-copy SBE/ITCH SIMD + BMI2 parser

// 32-byte wire frame:
//   [0..7]   big-endian packed header: [63:56] msg_type, [55:48] side_flags, [47:0] timestamp_ns
//   [8..15]  big-endian order_ref with non-contiguous bitfields extracted via BMI2 PEXT
//   [16..23] 8 ASCII decimal digits for price (ticks)
//   [24..31] 8 ASCII decimal digits for qty
struct alignas(32) ItchFrame {
    std::array<std::uint8_t, 32> raw{};
};
static_assert(sizeof(ItchFrame) == 32);

inline constexpr std::uint64_t kVenuePextMask = 0x00F0'0000'00F0'000FULL;
inline constexpr std::uint64_t kSeqPextMask = 0xFF0F'FFFF'FF0F'FFF0ULL;

struct ParsedItch {
    std::uint64_t timestamp_ns = 0;  // offset 0
    std::uint64_t seq_num = 0;       // offset 8
    std::uint32_t venue_id = 0;      // offset 16
    std::uint32_t price = 0;         // offset 20
    std::uint32_t qty = 0;           // offset 24
    std::uint8_t msg_type = 0;       // offset 28
    std::uint8_t side = 0;           // offset 29
    std::uint8_t flags = 0;          // offset 30
    std::uint8_t valid = 0;          // offset 31
    friend bool operator==(const ParsedItch&, const ParsedItch&) = default;
};
static_assert(sizeof(ParsedItch) == 32);
static_assert(offsetof(ParsedItch, timestamp_ns) == 0);
static_assert(offsetof(ParsedItch, seq_num) == 8);
static_assert(offsetof(ParsedItch, venue_id) == 16);
static_assert(offsetof(ParsedItch, price) == 20);
static_assert(offsetof(ParsedItch, qty) == 24);
static_assert(offsetof(ParsedItch, msg_type) == 28);
static_assert(offsetof(ParsedItch, side) == 29);
static_assert(offsetof(ParsedItch, flags) == 30);
static_assert(offsetof(ParsedItch, valid) == 31);

ItchFrame encode_itch_frame(std::uint8_t msg_type, std::uint8_t side, std::uint8_t flags,
                            std::uint64_t timestamp_ns, std::uint32_t venue_id, std::uint64_t seq_num,
                            std::uint32_t price, std::uint32_t qty);

// Parses `frames` into `out` (same size). Returns number of valid frames parsed.
std::size_t parse_itch_batch(std::span<const ItchFrame> frames, std::span<ParsedItch> out);

// ---------------------------------------------------------------- Task 5: Cache-warming myth vs reality

enum class WarmingMode : std::uint8_t {
    SteadyWarm = 0,
    Cold = 1,
    Blanket = 2,
    Surgical = 3,
};

struct alignas(64) HotTradingState {
    std::array<std::int64_t, 256> bid_px{};
    std::array<std::int64_t, 256> ask_px{};
    std::array<std::int64_t, 256> weights{};
    std::array<std::int64_t, 256> limits{};
};

struct WarmingTick {
    std::uint32_t symbol = 0;
    std::int32_t delta = 0;
    std::int64_t ref_px = 0;
};

struct WarmingReport {
    tira::asm_util::Percentiles warm_cycles{};      // undisturbed hot L1d (no warmer run)
    tira::asm_util::Percentiles cold_cycles{};      // clflush DRAM eviction
    tira::asm_util::Percentiles blanket_cycles{};   // naive blanket warmer (evicts L1d/L2!)
    tira::asm_util::Percentiles surgical_cycles{};  // surgical 8 KiB hot-set warming
    std::uint64_t checksum = 0;
};

std::int64_t evaluate_hot_tick(const HotTradingState& state, const WarmingTick& tick) noexcept;
WarmingReport run_warming_experiment(std::span<const WarmingTick> ticks, std::uint64_t seed);

// ---------------------------------------------------------------- Task 6: Non-temporal streaming audit log

struct alignas(64) AuditRecord {
    std::uint64_t seq = 0;
    std::uint64_t timestamp_ns = 0;
    std::int64_t price = 0;
    std::int64_t qty = 0;
    std::int64_t position = 0;
    std::uint32_t venue_id = 0;
    std::uint32_t status = 0;
    std::uint64_t order_id = 0;
    std::uint64_t checksum = 0;
    friend bool operator==(const AuditRecord&, const AuditRecord&) = default;
};
static_assert(sizeof(AuditRecord) == 64);

// Writes `records` to 64-byte-aligned `dst` using non-temporal streaming stores (vmovntdq + sfence).
void write_audit_log_nt(std::span<const AuditRecord> records, AuditRecord* dst);

// Writes a single 64-byte AuditRecord non-temporally to a 64-byte-aligned slot.
void append_audit_record_nt(const AuditRecord& record, AuditRecord* dst_slot);

// ---------------------------------------------------------------- Task 7: Dual carry-chain 256-bit MAC

struct U128 {
    std::uint64_t lo = 0;
    std::uint64_t hi = 0;
    friend bool operator==(const U128&, const U128&) = default;
};

struct U256 {
    std::array<std::uint64_t, 4> w{};  // little-endian limbs
    friend bool operator==(const U256&, const U256&) = default;
};

// Computes exact sum_{i=0}^{n-1} a[i] * b[i] (mod 2^256) using mulx/adcx/adox when ADX is available.
U256 mac_u128_to_u256(std::span<const U128> a, std::span<const U128> b);

// ---------------------------------------------------------------- Task 8: Mini tick-to-trade pipeline

struct RiskLimits {
    std::int64_t max_abs_position = 10'000;
    std::int64_t max_order_notional = 50'000'000;
    std::int64_t min_price = 100;
    std::int64_t max_price = 10'000'000;
    std::uint64_t kill_switch = 0;  // non-zero halts all orders
};

struct alignas(32) OutgoingOrder {
    std::array<std::uint8_t, 32> wire{};
    friend bool operator==(const OutgoingOrder&, const OutgoingOrder&) = default;
};
static_assert(sizeof(OutgoingOrder) == 32);

struct T2TStats {
    std::size_t ticks_processed = 0;
    std::size_t orders_sent = 0;
    std::size_t risk_rejects = 0;
    std::int64_t final_position = 0;
    std::uint64_t wire_hash = 0;
    tira::asm_util::Percentiles tick_cycles{};
};

T2TStats run_tick_to_trade(std::span<const ItchFrame> feed, const RiskLimits& limits,
                           std::span<OutgoingOrder> out_buf, AuditRecord* audit_ring = nullptr,
                           std::size_t audit_mask = 0, bool record_cycles = true);

// ---------------------------------------------------------------- Baselines (baseline.cpp)

namespace baseline {

SpscLatencyResult measure_spsc_mutex_pingpong(std::size_t iters);
WaitResult busy_wait_changed(const std::atomic<std::uint64_t>& flag, std::uint64_t expected, std::uint64_t max_cycles);
void match_orders(TopOfBook& book, std::span<const OrderEvent> events);
std::size_t parse_itch_batch(std::span<const ItchFrame> frames, std::span<ParsedItch> out);
void write_audit_log_temporal(std::span<const AuditRecord> records, AuditRecord* dst);
U256 mac_u128_to_u256(std::span<const U128> a, std::span<const U128> b);
T2TStats run_tick_to_trade(std::span<const ItchFrame> feed, const RiskLimits& limits,
                           std::span<OutgoingOrder> out_buf, AuditRecord* audit_ring = nullptr,
                           std::size_t audit_mask = 0, bool record_cycles = true);

}  // namespace baseline

}  // namespace w52
