// Task 8: Mini tick-to-trade pipeline (zero-copy SIMD+BMI2 decode -> branchless .S match
// -> integer microprice/imbalance signal -> asm goto cold-path risk gate -> wire encode + NT audit log).
#include "tasks.hpp"

#include <immintrin.h>

#include <algorithm>
#include <bit>
#include <cstring>
#include <vector>

extern "C" {
void w52_match_orders_asm(w52::TopOfBook* book, const w52::OrderEvent* events, std::size_t count) noexcept;
void w52_ntlog_append_one_asm(void* dst64, const void* src64) noexcept;
}

namespace w52 {

namespace {

inline std::uint64_t read_be64_t2t(const std::uint8_t* p) noexcept {
    std::uint64_t v = 0;
    std::memcpy(&v, p, sizeof(v));
    return std::byteswap(v);
}

inline void write_be64_t2t(std::uint8_t* p, std::uint64_t v) noexcept {
    const std::uint64_t be = std::byteswap(v);
    std::memcpy(p, &be, sizeof(be));
}

inline std::uint64_t fnv1a_32_t2t(const std::array<std::uint8_t, 32>& bytes) noexcept {
    std::uint64_t h = 14695981039346656037ULL;
    for (const std::uint8_t b : bytes) {
        h ^= b;
        h *= 1099511628211ULL;
    }
    return h;
}

// Fast single-frame SSE/AVX2 + BMI2 decoder (avoids batch overhead on single incoming packets).
inline bool decode_single_itch_fast(const ItchFrame& frame, ParsedItch& out) noexcept {
    const auto* raw = frame.raw.data();
    const __m128i chars = _mm_loadu_si128(reinterpret_cast<const __m128i*>(raw + 16));
    const __m128i digits = _mm_sub_epi8(chars, _mm_set1_epi8('0'));
    const __m128i bias = _mm_set1_epi8(static_cast<char>(-128));
    const __m128i bad = _mm_cmpgt_epi8(_mm_add_epi8(digits, bias), _mm_set1_epi8(static_cast<char>(-128 + 9)));
    if (_mm_movemask_epi8(bad) != 0) {
        out.valid = 0;
        return false;
    }
    const __m128i pairs = _mm_maddubs_epi16(digits, _mm_set1_epi16(0x010A));
    const __m128i quads = _mm_madd_epi16(pairs, _mm_set1_epi32(0x00010064));
    alignas(16) std::uint32_t q[4];
    _mm_store_si128(reinterpret_cast<__m128i*>(q), quads);

    const std::uint64_t hdr = read_be64_t2t(raw);
    const std::uint64_t ref = read_be64_t2t(raw + 8);
    const std::uint8_t sf = static_cast<std::uint8_t>((hdr >> 48) & 0xFFu);

    out.timestamp_ns = hdr & 0x0000'FFFF'FFFF'FFFFULL;
    out.msg_type = static_cast<std::uint8_t>(hdr >> 56);
    out.side = static_cast<std::uint8_t>(sf >> 7);
    out.flags = static_cast<std::uint8_t>(sf & 0x7Fu);
    out.venue_id = static_cast<std::uint32_t>(_pext_u64(ref, kVenuePextMask));
    out.seq_num = _pext_u64(ref, kSeqPextMask);
    out.price = q[0] * 10000u + q[1];
    out.qty = q[2] * 10000u + q[3];
    out.valid = 1;
    return true;
}

// Placed in .text.unlikely so risk-breach handling never pollutes the hot L1i cache lines.
[[gnu::noinline, gnu::cold]] void record_risk_reject_cold(T2TStats& stats) noexcept {
    ++stats.risk_rejects;
}

}  // namespace

T2TStats run_tick_to_trade(std::span<const ItchFrame> feed, const RiskLimits& limits,
                           std::span<OutgoingOrder> out_buf, AuditRecord* audit_ring,
                           std::size_t audit_mask, bool record_cycles) {
    TopOfBook book{};
    T2TStats stats{};
    std::int64_t position = 0;
    std::size_t audit_idx = 0;
    std::vector<double> samples;
    if (record_cycles) samples.reserve(feed.size());

    for (std::size_t i = 0; i < feed.size(); ++i) {
        const std::uint64_t t0 = record_cycles ? tira::asm_util::rdtsc_begin() : 0;

        ParsedItch parsed{};
        if (!decode_single_itch_fast(feed[i], parsed) || parsed.qty == 0) {
            if (record_cycles) samples.push_back(static_cast<double>(tira::asm_util::rdtsc_end() - t0));
            continue;
        }
        ++stats.ticks_processed;

        const OrderEvent ev{
            .price = static_cast<std::int64_t>(parsed.price),
            .qty = static_cast<std::int64_t>(parsed.qty),
            .side = parsed.side,
            .flags = parsed.flags,
            .order_id = parsed.seq_num,
        };
        w52_match_orders_asm(&book, &ev, 1);

        // Branchless signal computation (2:1 top-of-book imbalance trigger)
        const bool both_active = (book.best_bid_qty > 0) & (book.best_ask_qty > 0);
        const bool buy_sig = both_active & (book.best_bid_qty >= (book.best_ask_qty << 1));
        const bool sell_sig = both_active & (!buy_sig) & (book.best_ask_qty >= (book.best_bid_qty << 1));
        const bool fire = buy_sig | sell_sig;

        if (fire) {
            const std::uint8_t out_side = buy_sig ? 0u : 1u;
            const std::int64_t out_px = buy_sig ? book.best_ask_px : book.best_bid_px;
            const std::int64_t contra_qty = buy_sig ? book.best_ask_qty : book.best_bid_qty;
            const std::int64_t out_qty = contra_qty < 100 ? contra_qty : 100;

            const std::int64_t next_pos = buy_sig ? (position + out_qty) : (position - out_qty);
            const std::int64_t abs_next = next_pos < 0 ? -next_pos : next_pos;
            const std::int64_t notional = out_px * out_qty;

            // Pack all risk checks into one bitmask so asm goto executes a single fall-through test.
            const std::uint64_t breach_mask =
                (limits.kill_switch != 0 ? 1ULL : 0ULL) |
                (abs_next > limits.max_abs_position ? 2ULL : 0ULL) |
                (notional > limits.max_order_notional ? 4ULL : 0ULL) |
                (out_px < limits.min_price ? 8ULL : 0ULL) |
                (out_px > limits.max_price ? 16ULL : 0ULL);

            asm goto("test %0, %0\n\tjnz %l[risk_breach]" : : "r"(breach_mask) : "cc" : risk_breach);

            // Hot straight-line encode + non-temporal audit emit path
            {
                position = next_pos;
                OutgoingOrder ord{};
                const std::uint64_t hdr = (std::uint64_t{'O'} << 56) | (std::uint64_t{out_side} << 48) |
                                          (parsed.timestamp_ns & 0x0000'FFFF'FFFF'FFFFULL);
                write_be64_t2t(ord.wire.data(), hdr);
                write_be64_t2t(ord.wire.data() + 8, parsed.seq_num);
                write_be64_t2t(ord.wire.data() + 16, static_cast<std::uint64_t>(out_px));
                write_be64_t2t(ord.wire.data() + 24, static_cast<std::uint64_t>(out_qty));
                if (stats.orders_sent < out_buf.size()) {
                    out_buf[stats.orders_sent] = ord;
                }
                stats.wire_hash = stats.wire_hash * 1315423911ULL + fnv1a_32_t2t(ord.wire);
                ++stats.orders_sent;

                if (audit_ring != nullptr) {
                    const AuditRecord rec{
                        .seq = parsed.seq_num,
                        .timestamp_ns = parsed.timestamp_ns,
                        .price = out_px,
                        .qty = out_qty,
                        .position = position,
                        .venue_id = parsed.venue_id,
                        .status = 1u,
                        .order_id = stats.orders_sent,
                        .checksum = stats.wire_hash,
                    };
                    w52_ntlog_append_one_asm(&audit_ring[audit_idx & audit_mask], &rec);
                    ++audit_idx;
                }
            }
            goto tick_done;

        risk_breach:
            [[unlikely]] record_risk_reject_cold(stats);
        }

    tick_done:
        if (record_cycles) samples.push_back(static_cast<double>(tira::asm_util::rdtsc_end() - t0));
    }

    stats.final_position = position;
    if (record_cycles) stats.tick_cycles = tira::asm_util::summarize_cycles(std::move(samples));
    return stats;
}

}  // namespace w52
