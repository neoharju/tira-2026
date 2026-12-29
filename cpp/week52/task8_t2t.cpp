// Task 8: Mini tick-to-trade pipeline (zero-copy SIMD+BMI2 decode -> 100%-branchless cmov match
// -> branchless microprice/imbalance signal -> asm goto cold-path risk gate -> wire encode + NT audit log).
#include "tasks.hpp"

#include <immintrin.h>

#include <algorithm>
#include <bit>
#include <cstring>
#include <vector>

extern "C" {
void w52_ntlog_append_one_asm(void* dst64, const void* src64) noexcept;
}

namespace w52 {

namespace {

static_assert(std::endian::native == std::endian::little);

inline std::uint64_t read_be64_t2t(const std::uint8_t* p) noexcept {
    std::uint64_t v = 0;
    std::memcpy(&v, p, sizeof(v));
    return std::byteswap(v);
}

inline void write_raw64_t2t(std::uint8_t* p, std::uint64_t raw_le) noexcept {
    std::memcpy(p, &raw_le, sizeof(raw_le));
}

// Hash 8 bytes of a pre-byteswapped big-endian word directly from a GPR:
// eliminates the ~15-cycle Skylake Store-to-Load Forwarding (STLF) stall that occurs
// when writing 4x 8-byte words to an OutgoingOrder buffer and immediately reading 32x 1-byte loads.
inline std::uint64_t fnv1a_u64_bytes(std::uint64_t h, std::uint64_t w) noexcept {
    constexpr std::uint64_t kPrime = 1099511628211ULL;
    h = (h ^ (w & 0xFFu)) * kPrime;
    h = (h ^ ((w >> 8) & 0xFFu)) * kPrime;
    h = (h ^ ((w >> 16) & 0xFFu)) * kPrime;
    h = (h ^ ((w >> 24) & 0xFFu)) * kPrime;
    h = (h ^ ((w >> 32) & 0xFFu)) * kPrime;
    h = (h ^ ((w >> 40) & 0xFFu)) * kPrime;
    h = (h ^ ((w >> 48) & 0xFFu)) * kPrime;
    h = (h ^ (w >> 56)) * kPrime;
    return h;
}

inline std::uint64_t fnv1a_32_words(std::uint64_t w0, std::uint64_t w1, std::uint64_t w2,
                                    std::uint64_t w3) noexcept {
    std::uint64_t h = 14695981039346656037ULL;
    h = fnv1a_u64_bytes(h, w0);
    h = fnv1a_u64_bytes(h, w1);
    h = fnv1a_u64_bytes(h, w2);
    h = fnv1a_u64_bytes(h, w3);
    return h;
}

// Select (out0, out1) = (sf & 0x80) == 0 ? (a, b) : (b, a) using one testb + two cmovne.
inline void select_side_pair(std::uint32_t sf, std::int64_t a, std::int64_t b, std::int64_t& out0,
                             std::int64_t& out1) noexcept {
    out0 = a;
    out1 = b;
    asm("testb $0x80, %b[sf]\n\t"
        "cmovneq %[b], %[o0]\n\t"
        "cmovneq %[a], %[o1]"
        : [o0] "+&r"(out0), [o1] "+&r"(out1)
        : [sf] "q"(sf), [a] "r"(a), [b] "r"(b)
        : "cc");
}

// Guaranteed branchless conditional select via inline asm `cmov`.
inline std::int64_t cmov_i64(bool cond, std::int64_t if_true, std::int64_t if_false) noexcept {
    std::int64_t res = if_false;
    asm("testl %[c], %[c]\n\tcmovneq %[t], %[r]"
        : [r] "+r"(res)
        : [c] "r"(static_cast<int>(cond)), [t] "r"(if_true)
        : "cc");
    return res;
}

// Fast single-frame SSE/AVX2 decoder for the hot T2T path (zero stack spill via
// packs_epi32 + madd_epi16). Defers BMI2 pext extraction of ref/venue until a
// trade signal actually fires.
inline bool decode_single_itch_fast(const ItchFrame& frame, std::uint32_t& px_out,
                                    std::uint32_t& qty_out) noexcept {
    const auto* raw = frame.raw.data();
    const __m128i chars = _mm_loadu_si128(reinterpret_cast<const __m128i*>(raw + 16));
    const __m128i digits = _mm_sub_epi8(chars, _mm_set1_epi8('0'));
    const __m128i bias = _mm_set1_epi8(static_cast<char>(-128));
    const __m128i bad = _mm_cmpgt_epi8(_mm_add_epi8(digits, bias), _mm_set1_epi8(static_cast<char>(-128 + 9)));
    if (_mm_movemask_epi8(bad) != 0) [[unlikely]] {
        return false;
    }
    const __m128i pairs = _mm_maddubs_epi16(digits, _mm_set1_epi16(0x010A));
    const __m128i quads = _mm_madd_epi16(pairs, _mm_set1_epi32(0x00010064));
    const __m128i vals = _mm_madd_epi16(_mm_packs_epi32(quads, quads), _mm_set1_epi32(0x00012710));
    const std::uint64_t pq = static_cast<std::uint64_t>(_mm_cvtsi128_si64(vals));

    px_out = static_cast<std::uint32_t>(pq);
    qty_out = static_cast<std::uint32_t>(pq >> 32);
    return true;
}

// Inline 100%-branchless, zero-setcc top-of-book single-order transition:
// keeps all 4 BBO words live in registers with ZERO data-dependent branches.
inline void match_one_branchless(std::int64_t& bid_px, std::int64_t& bid_qty, std::int64_t& ask_px,
                                 std::int64_t& ask_qty, std::int64_t px, std::int64_t qty,
                                 std::uint32_t sf) noexcept {
    std::int64_t contra_px = 0, own_px = 0;
    std::int64_t contra_qty = 0, own_qty = 0;
    select_side_pair(sf, ask_px, bid_px, contra_px, own_px);
    select_side_pair(sf, ask_qty, bid_qty, contra_qty, own_qty);

    const std::int64_t zero = 0;
    std::int64_t exec = qty;
    std::int64_t sell_exec = 0;
    std::int64_t rest_qty = qty;
    asm("cmpq %[exec], %[cq]\n\t"
        "cmovlq %[cq], %[exec]\n\t"
        "movq %[exec], %[se]\n\t"
        "cmpq %[cpx], %[px]\n\t"
        "cmovlq %[z], %[exec]\n\t"
        "cmovgq %[z], %[se]\n\t"
        "testb $0x80, %b[sf]\n\t"
        "cmovneq %[se], %[exec]\n\t"
        "subq %[exec], %[cq]\n\t"
        "subq %[exec], %[rq]\n\t"
        "testb $1, %b[sf]\n\t"
        "cmovneq %[z], %[rq]"
        : [exec] "+&r"(exec), [se] "=&r"(sell_exec), [cq] "+&r"(contra_qty), [rq] "+&r"(rest_qty)
        : [cpx] "r"(contra_px), [px] "r"(px), [sf] "q"(sf), [z] "r"(zero)
        : "cc");

    std::int64_t empty_contra = kEmptyAskPrice;
    asm("testb $0x80, %b[sf]\n\t"
        "cmovneq %[z], %[ec]\n\t"
        "testq %[cq], %[cq]\n\t"
        "cmoveq %[ec], %[cpx]"
        : [ec] "+&r"(empty_contra), [cpx] "+&r"(contra_px)
        : [sf] "q"(sf), [z] "r"(zero), [cq] "r"(contra_qty)
        : "cc");

    std::int64_t new_own_px = own_px;
    std::int64_t new_own_qty = own_qty;
    std::int64_t s_px = own_px;
    std::int64_t s_qty = own_qty;
    const std::int64_t join_qty = own_qty + rest_qty;
    asm("cmpq %[opx], %[px]\n\t"
        "cmoveq %[jq], %[bq]\n\t"
        "cmoveq %[jq], %[sq]\n\t"
        "cmovgq %[px], %[bpx]\n\t"
        "cmovgq %[rq], %[bq]\n\t"
        "cmovlq %[px], %[spx]\n\t"
        "cmovlq %[rq], %[sq]\n\t"
        "testb $0x80, %b[sf]\n\t"
        "cmovneq %[spx], %[bpx]\n\t"
        "cmovneq %[sq], %[bq]\n\t"
        "testq %[oq], %[oq]\n\t"
        "cmoveq %[px], %[bpx]\n\t"
        "cmoveq %[rq], %[bq]\n\t"
        "testq %[rq], %[rq]\n\t"
        "cmoveq %[opx], %[bpx]\n\t"
        "cmoveq %[oq], %[bq]"
        : [bpx] "+&r"(new_own_px), [bq] "+&r"(new_own_qty), [spx] "+&r"(s_px), [sq] "+&r"(s_qty)
        : [opx] "r"(own_px), [oq] "r"(own_qty), [px] "r"(px), [rq] "r"(rest_qty), [jq] "r"(join_qty), [sf] "q"(sf)
        : "cc");

    select_side_pair(sf, new_own_px, contra_px, bid_px, ask_px);
    select_side_pair(sf, new_own_qty, contra_qty, bid_qty, ask_qty);
}

// Placed in .text.unlikely so risk-breach handling never pollutes the hot L1i cache lines.
[[gnu::noinline, gnu::cold]] void record_risk_reject_cold(std::size_t& risk_rejects) noexcept {
    ++risk_rejects;
}

template <bool RecordCycles, bool WithAudit>
T2TStats run_tick_to_trade_impl(std::span<const ItchFrame> feed, const RiskLimits& limits,
                                std::span<OutgoingOrder> out_buf, AuditRecord* audit_ring,
                                std::size_t audit_mask) {
    std::int64_t bid_px = kEmptyBidPrice;
    std::int64_t bid_qty = 0;
    std::int64_t ask_px = kEmptyAskPrice;
    std::int64_t ask_qty = 0;

    std::size_t ticks_processed = 0;
    std::size_t orders_sent = 0;
    std::size_t risk_rejects = 0;
    std::int64_t position = 0;
    std::uint64_t wire_hash = 0;
    std::size_t audit_idx = 0;

    const ItchFrame* __restrict fptr = feed.data();
    const std::size_t n = feed.size();
    OutgoingOrder* __restrict optr = out_buf.data();
    const std::size_t out_cap = out_buf.size();

    // Hoist risk limits into registers so the hot loop does zero redundant reloads.
    const std::int64_t lim_max_pos = limits.max_abs_position;
    const std::int64_t lim_max_notional = limits.max_order_notional;
    const std::int64_t lim_min_px = limits.min_price;
    const std::int64_t lim_max_px = limits.max_price;
    const std::uint64_t lim_kill = limits.kill_switch;

    std::vector<double> samples;
    if constexpr (RecordCycles) samples.reserve(n);

    for (std::size_t i = 0; i < n; ++i) {
        std::uint64_t t0 = 0;
        if constexpr (RecordCycles) t0 = tira::asm_util::rdtsc_begin();

        std::uint32_t px_in = 0, qty_in = 0;
        if (!decode_single_itch_fast(fptr[i], px_in, qty_in) || qty_in == 0u) [[unlikely]] {
            if constexpr (RecordCycles) samples.push_back(static_cast<double>(tira::asm_util::rdtsc_end() - t0));
            continue;
        }
        ++ticks_processed;

        const std::uint32_t sf = fptr[i].raw[1];
        match_one_branchless(bid_px, bid_qty, ask_px, ask_qty, static_cast<std::int64_t>(px_in),
                             static_cast<std::int64_t>(qty_in), sf);

        // Branchless signal computation (2:1 top-of-book imbalance trigger)
        const bool both_active = (bid_qty > 0) & (ask_qty > 0);
        const bool buy_sig = both_active & (bid_qty >= (ask_qty << 1));
        const bool sell_sig = both_active & (!buy_sig) & (ask_qty >= (bid_qty << 1));
        const bool fire = buy_sig | sell_sig;

        if (fire) {
            const std::uint8_t out_side = buy_sig ? 0u : 1u;
            const std::int64_t out_px = cmov_i64(buy_sig, ask_px, bid_px);
            const std::int64_t contra_qty = cmov_i64(buy_sig, ask_qty, bid_qty);
            const std::int64_t out_qty = cmov_i64(contra_qty < 100, contra_qty, 100);

            const std::int64_t next_pos = cmov_i64(buy_sig, position + out_qty, position - out_qty);
            const std::int64_t abs_next = cmov_i64(next_pos < 0, -next_pos, next_pos);
            const std::int64_t notional = out_px * out_qty;

            // Pack all risk checks into one bitmask so asm goto executes a single fall-through test.
            const std::uint64_t breach_mask =
                (lim_kill != 0 ? 1ULL : 0ULL) |
                (abs_next > lim_max_pos ? 2ULL : 0ULL) |
                (notional > lim_max_notional ? 4ULL : 0ULL) |
                (out_px < lim_min_px ? 8ULL : 0ULL) |
                (out_px > lim_max_px ? 16ULL : 0ULL);

            asm goto("test %0, %0\n\tjnz %l[risk_breach]" : : "r"(breach_mask) : "cc" : risk_breach);

            // Hot straight-line encode + register-direct FNV-1a (zero STLF stall) + optional NT audit
            {
                position = next_pos;
                const std::uint64_t hdr_in = read_be64_t2t(fptr[i].raw.data());
                const std::uint64_t ref = read_be64_t2t(fptr[i].raw.data() + 8);
                const std::uint64_t seq_num = _pext_u64(ref, kSeqPextMask);
                const std::uint64_t ts_ns = hdr_in & 0x0000'FFFF'FFFF'FFFFULL;

                const std::uint64_t hdr = (std::uint64_t{'O'} << 56) | (std::uint64_t{out_side} << 48) | ts_ns;
                const std::uint64_t w0 = std::byteswap(hdr);
                const std::uint64_t w1 = std::byteswap(seq_num);
                const std::uint64_t w2 = std::byteswap(static_cast<std::uint64_t>(out_px));
                const std::uint64_t w3 = std::byteswap(static_cast<std::uint64_t>(out_qty));

                if (orders_sent < out_cap) [[likely]] {
                    auto* dst = optr[orders_sent].wire.data();
                    write_raw64_t2t(dst + 0, w0);
                    write_raw64_t2t(dst + 8, w1);
                    write_raw64_t2t(dst + 16, w2);
                    write_raw64_t2t(dst + 24, w3);
                }
                wire_hash = wire_hash * 1315423911ULL + fnv1a_32_words(w0, w1, w2, w3);
                ++orders_sent;

                if constexpr (WithAudit) {
                    const AuditRecord rec{
                        .seq = seq_num,
                        .timestamp_ns = ts_ns,
                        .price = out_px,
                        .qty = out_qty,
                        .position = position,
                        .venue_id = static_cast<std::uint32_t>(_pext_u64(ref, kVenuePextMask)),
                        .status = 1u,
                        .order_id = orders_sent,
                        .checksum = wire_hash,
                    };
                    w52_ntlog_append_one_asm(&audit_ring[audit_idx & audit_mask], &rec);
                    ++audit_idx;
                }
            }
            goto tick_done;

        risk_breach:
            [[unlikely]] record_risk_reject_cold(risk_rejects);
        }

    tick_done:
        if constexpr (RecordCycles) samples.push_back(static_cast<double>(tira::asm_util::rdtsc_end() - t0));
    }

    T2TStats stats{};
    stats.ticks_processed = ticks_processed;
    stats.orders_sent = orders_sent;
    stats.risk_rejects = risk_rejects;
    stats.final_position = position;
    stats.wire_hash = wire_hash;
    if constexpr (RecordCycles) stats.tick_cycles = tira::asm_util::summarize_cycles(std::move(samples));
    return stats;
}

}  // namespace

T2TStats run_tick_to_trade(std::span<const ItchFrame> feed, const RiskLimits& limits,
                           std::span<OutgoingOrder> out_buf, AuditRecord* audit_ring,
                           std::size_t audit_mask, bool record_cycles) {
    if (audit_ring != nullptr) {
        if (record_cycles) {
            return run_tick_to_trade_impl<true, true>(feed, limits, out_buf, audit_ring, audit_mask);
        }
        return run_tick_to_trade_impl<false, true>(feed, limits, out_buf, audit_ring, audit_mask);
    }
    if (record_cycles) {
        return run_tick_to_trade_impl<true, false>(feed, limits, out_buf, nullptr, 0);
    }
    return run_tick_to_trade_impl<false, false>(feed, limits, out_buf, nullptr, 0);
}

}  // namespace w52
