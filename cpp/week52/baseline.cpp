// Reference C++23 baselines for Week 52 (compiled at normal -O3 in release).
#include "tasks.hpp"

#include <algorithm>
#include <bit>
#include <condition_variable>
#include <cstring>
#include <mutex>
#include <thread>
#include <vector>

namespace w52 {

namespace {

inline void write_be64(std::uint8_t* dst, std::uint64_t v) noexcept {
    const std::uint64_t be = std::byteswap(v);
    std::memcpy(dst, &be, sizeof(be));
}

inline std::uint64_t read_be64(const std::uint8_t* src) noexcept {
    std::uint64_t be = 0;
    std::memcpy(&be, src, sizeof(be));
    return std::byteswap(be);
}

inline void write_ascii8(std::uint8_t* dst, std::uint32_t v) noexcept {
    for (int i = 7; i >= 0; --i) {
        dst[i] = static_cast<std::uint8_t>('0' + (v % 10u));
        v /= 10u;
    }
}

inline std::uint64_t scatter_mask(std::uint64_t bits, std::uint64_t mask) noexcept {
    std::uint64_t res = 0;
    std::uint64_t src_bit = 0;
    for (unsigned b = 0; b < 64; ++b) {
        if ((mask >> b) & 1ULL) {
            if ((bits >> src_bit) & 1ULL) res |= (1ULL << b);
            ++src_bit;
        }
    }
    return res;
}

inline std::uint64_t gather_mask(std::uint64_t word, std::uint64_t mask) noexcept {
    std::uint64_t res = 0;
    std::uint64_t dst_bit = 0;
    for (unsigned b = 0; b < 64; ++b) {
        if ((mask >> b) & 1ULL) {
            if ((word >> b) & 1ULL) res |= (1ULL << dst_bit);
            ++dst_bit;
        }
    }
    return res;
}

inline std::uint64_t fnv1a_32(const std::array<std::uint8_t, 32>& bytes) noexcept {
    std::uint64_t h = 14695981039346656037ULL;
    for (const std::uint8_t b : bytes) {
        h ^= b;
        h *= 1099511628211ULL;
    }
    return h;
}

}  // namespace

ItchFrame encode_itch_frame(std::uint8_t msg_type, std::uint8_t side, std::uint8_t flags,
                            std::uint64_t timestamp_ns, std::uint32_t venue_id, std::uint64_t seq_num,
                            std::uint32_t price, std::uint32_t qty) {
    ItchFrame f{};
    const std::uint8_t side_flags = static_cast<std::uint8_t>(((side & 1u) << 7) | (flags & 0x7Fu));
    const std::uint64_t hdr = (std::uint64_t{msg_type} << 56) | (std::uint64_t{side_flags} << 48) |
                              (timestamp_ns & 0x0000'FFFF'FFFF'FFFFULL);
    const std::uint64_t ref = scatter_mask(venue_id, kVenuePextMask) | scatter_mask(seq_num, kSeqPextMask);
    write_be64(f.raw.data(), hdr);
    write_be64(f.raw.data() + 8, ref);
    write_ascii8(f.raw.data() + 16, price);
    write_ascii8(f.raw.data() + 24, qty);
    return f;
}

namespace baseline {

SpscLatencyResult measure_spsc_mutex_pingpong(std::size_t iters) {
    struct Channel {
        std::mutex mu;
        std::condition_variable cv;
        std::uint64_t value = 0;
        bool ready = false;
    };
    Channel ping, pong;
    std::vector<double> samples;
    samples.reserve(iters);

    std::jthread responder([&] {
        for (std::size_t i = 0; i < iters; ++i) {
            std::uint64_t v = 0;
            {
                std::unique_lock lk(ping.mu);
                ping.cv.wait(lk, [&] { return ping.ready; });
                v = ping.value;
                ping.ready = false;
            }
            {
                std::lock_guard lk(pong.mu);
                pong.value = v ^ 0x9E3779B97F4A7C15ULL;
                pong.ready = true;
            }
            pong.cv.notify_one();
        }
    });

    std::uint64_t checksum = 0;
    for (std::size_t i = 0; i < iters; ++i) {
        const std::uint64_t t0 = tira::asm_util::rdtsc_begin();
        {
            std::lock_guard lk(ping.mu);
            ping.value = i + 1;
            ping.ready = true;
        }
        ping.cv.notify_one();
        std::uint64_t resp = 0;
        {
            std::unique_lock lk(pong.mu);
            pong.cv.wait(lk, [&] { return pong.ready; });
            resp = pong.value;
            pong.ready = false;
        }
        const std::uint64_t t1 = tira::asm_util::rdtsc_end();
        checksum = checksum * 1315423911ULL + resp;
        samples.push_back(static_cast<double>(t1 - t0) * 0.5);
    }

    return SpscLatencyResult{
        .one_way_cycles = tira::asm_util::summarize_cycles(std::move(samples)),
        .checksum = checksum,
        .used_hw_cldemote = false,
    };
}

WaitResult busy_wait_changed(const std::atomic<std::uint64_t>& flag, std::uint64_t expected,
                             std::uint64_t max_cycles) {
    const std::uint64_t start = tira::asm_util::rdtsc_begin();
    std::uint64_t polls = 0;
    for (;;) {
        const std::uint64_t v = flag.load(std::memory_order_acquire);
        ++polls;
        if (v != expected) {
            return WaitResult{.value = v, .timed_out = false, .used_waitpkg = false, .polls = polls};
        }
        if (tira::asm_util::rdtsc_end() - start >= max_cycles) {
            return WaitResult{.value = v, .timed_out = true, .used_waitpkg = false, .polls = polls};
        }
    }
}

void match_orders(TopOfBook& book, std::span<const OrderEvent> events) {
    for (const OrderEvent& ev : events) {
        if (ev.side == 0) {
            // Buy order against best ask
            std::int64_t exec = 0;
            if (book.best_ask_qty > 0 && ev.price >= book.best_ask_px) {
                exec = std::min(ev.qty, book.best_ask_qty);
                book.best_ask_qty -= exec;
                book.filled_qty += exec;
                book.filled_trades += 1;
                book.filled_value += exec * book.best_ask_px;
                if (book.best_ask_qty == 0) {
                    book.best_ask_px = kEmptyAskPrice;
                }
            }
            const std::int64_t rem = ev.qty - exec;
            if (rem > 0 && (ev.flags & 1u) == 0u) {
                if (book.best_bid_qty == 0 || ev.price > book.best_bid_px) {
                    book.best_bid_px = ev.price;
                    book.best_bid_qty = rem;
                    book.rested_orders += 1;
                } else if (ev.price == book.best_bid_px) {
                    book.best_bid_qty += rem;
                    book.rested_orders += 1;
                }
            }
        } else {
            // Sell order against best bid
            std::int64_t exec = 0;
            if (book.best_bid_qty > 0 && ev.price <= book.best_bid_px) {
                exec = std::min(ev.qty, book.best_bid_qty);
                book.best_bid_qty -= exec;
                book.filled_qty += exec;
                book.filled_trades += 1;
                book.filled_value += exec * book.best_bid_px;
                if (book.best_bid_qty == 0) {
                    book.best_bid_px = kEmptyBidPrice;
                }
            }
            const std::int64_t rem = ev.qty - exec;
            if (rem > 0 && (ev.flags & 1u) == 0u) {
                if (book.best_ask_qty == 0 || ev.price < book.best_ask_px) {
                    book.best_ask_px = ev.price;
                    book.best_ask_qty = rem;
                    book.rested_orders += 1;
                } else if (ev.price == book.best_ask_px) {
                    book.best_ask_qty += rem;
                    book.rested_orders += 1;
                }
            }
        }
    }
}

std::size_t parse_itch_batch(std::span<const ItchFrame> frames, std::span<ParsedItch> out) {
    const std::size_t n = std::min(frames.size(), out.size());
    std::size_t valid_count = 0;
    for (std::size_t i = 0; i < n; ++i) {
        const auto& raw = frames[i].raw;
        const std::uint64_t hdr = read_be64(raw.data());
        const std::uint64_t ref = read_be64(raw.data() + 8);
        bool ok = true;
        std::uint32_t px = 0;
        for (std::size_t j = 16; j < 24; ++j) {
            const unsigned d = static_cast<unsigned>(raw[j]) - static_cast<unsigned>('0');
            if (d > 9u) ok = false;
            px = px * 10u + d;
        }
        std::uint32_t qty = 0;
        for (std::size_t j = 24; j < 32; ++j) {
            const unsigned d = static_cast<unsigned>(raw[j]) - static_cast<unsigned>('0');
            if (d > 9u) ok = false;
            qty = qty * 10u + d;
        }
        const std::uint8_t sf = static_cast<std::uint8_t>((hdr >> 48) & 0xFFu);
        ParsedItch p{};
        p.timestamp_ns = hdr & 0x0000'FFFF'FFFF'FFFFULL;
        p.msg_type = static_cast<std::uint8_t>(hdr >> 56);
        p.side = static_cast<std::uint8_t>(sf >> 7);
        p.flags = static_cast<std::uint8_t>(sf & 0x7Fu);
        p.venue_id = static_cast<std::uint32_t>(gather_mask(ref, kVenuePextMask));
        p.seq_num = gather_mask(ref, kSeqPextMask);
        p.price = ok ? px : 0u;
        p.qty = ok ? qty : 0u;
        p.valid = ok ? 1u : 0u;
        out[i] = p;
        valid_count += p.valid;
    }
    return valid_count;
}

void write_audit_log_temporal(std::span<const AuditRecord> records, AuditRecord* dst) {
    if (records.empty()) return;
    std::memcpy(dst, records.data(), records.size() * sizeof(AuditRecord));
}

U256 mac_u128_to_u256(std::span<const U128> a, std::span<const U128> b) {
    const std::size_t n = std::min(a.size(), b.size());
    U256 acc{};
    for (std::size_t i = 0; i < n; ++i) {
        const auto add_limb = [](std::uint64_t x, std::uint64_t y, std::uint64_t carry_in,
                                 std::uint64_t& carry_out) noexcept -> std::uint64_t {
            const std::uint64_t s1 = x + y;
            const std::uint64_t c1 = s1 < x ? 1ULL : 0ULL;
            const std::uint64_t s2 = s1 + carry_in;
            const std::uint64_t c2 = s2 < s1 ? 1ULL : 0ULL;
            carry_out = c1 + c2;
            return s2;
        };
        const auto mul64 = [](std::uint64_t u, std::uint64_t v) noexcept -> std::pair<std::uint64_t, std::uint64_t> {
            const std::uint64_t u0 = u & 0xFFFFFFFFULL;
            const std::uint64_t u1 = u >> 32;
            const std::uint64_t v0 = v & 0xFFFFFFFFULL;
            const std::uint64_t v1 = v >> 32;
            const std::uint64_t p00 = u0 * v0;
            const std::uint64_t p01 = u0 * v1;
            const std::uint64_t p10 = u1 * v0;
            const std::uint64_t p11 = u1 * v1;
            const std::uint64_t mid = (p00 >> 32) + (p01 & 0xFFFFFFFFULL) + (p10 & 0xFFFFFFFFULL);
            const std::uint64_t lo = (p00 & 0xFFFFFFFFULL) | (mid << 32);
            const std::uint64_t hi = p11 + (p01 >> 32) + (p10 >> 32) + (mid >> 32);
            return {lo, hi};
        };

        const auto [p00_lo, p00_hi] = mul64(a[i].lo, b[i].lo);
        const auto [p01_lo, p01_hi] = mul64(a[i].lo, b[i].hi);
        const auto [p10_lo, p10_hi] = mul64(a[i].hi, b[i].lo);
        const auto [p11_lo, p11_hi] = mul64(a[i].hi, b[i].hi);

        std::uint64_t c = 0;
        std::uint64_t t1 = add_limb(p00_hi, p01_lo, 0, c);
        std::uint64_t c_a = c;
        t1 = add_limb(t1, p10_lo, 0, c);
        const std::uint64_t carry_to_2 = c_a + c;

        std::uint64_t t2 = add_limb(p01_hi, p10_hi, carry_to_2, c);
        std::uint64_t c_b = c;
        t2 = add_limb(t2, p11_lo, 0, c);
        const std::uint64_t carry_to_3 = c_b + c;
        const std::uint64_t t3 = p11_hi + carry_to_3;

        std::uint64_t ac = 0;
        acc.w[0] = add_limb(acc.w[0], p00_lo, 0, ac);
        acc.w[1] = add_limb(acc.w[1], t1, ac, ac);
        acc.w[2] = add_limb(acc.w[2], t2, ac, ac);
        acc.w[3] = add_limb(acc.w[3], t3, ac, ac);
    }
    return acc;
}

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
        const std::span<const ItchFrame> single_in{&feed[i], 1};
        const std::span<ParsedItch> single_out{&parsed, 1};
        if (baseline::parse_itch_batch(single_in, single_out) == 0 || parsed.qty == 0) {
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
        baseline::match_orders(book, std::span<const OrderEvent>{&ev, 1});

        // Signal: when both sides exist and top-of-book imbalance exceeds 2:1, emit passive/aggressive order
        bool fire = false;
        std::uint8_t out_side = 0;
        std::int64_t out_px = 0;
        std::int64_t out_qty = 0;
        if (book.best_bid_qty > 0 && book.best_ask_qty > 0) {
            if (book.best_bid_qty >= 2 * book.best_ask_qty) {
                fire = true;
                out_side = 0;
                out_px = book.best_ask_px;
                out_qty = std::min<std::int64_t>(book.best_ask_qty, 100);
            } else if (book.best_ask_qty >= 2 * book.best_bid_qty) {
                fire = true;
                out_side = 1;
                out_px = book.best_bid_px;
                out_qty = std::min<std::int64_t>(book.best_bid_qty, 100);
            }
        }

        if (fire) {
            const std::int64_t next_pos = out_side == 0 ? (position + out_qty) : (position - out_qty);
            const std::int64_t abs_next = next_pos < 0 ? -next_pos : next_pos;
            const std::int64_t notional = out_px * out_qty;
            const bool breach = (limits.kill_switch != 0) || (abs_next > limits.max_abs_position) ||
                                (notional > limits.max_order_notional) || (out_px < limits.min_price) ||
                                (out_px > limits.max_price);
            if (breach) {
                ++stats.risk_rejects;
            } else {
                position = next_pos;
                OutgoingOrder ord{};
                const std::uint64_t hdr = (std::uint64_t{'O'} << 56) | (std::uint64_t{out_side} << 48) |
                                          (parsed.timestamp_ns & 0x0000'FFFF'FFFF'FFFFULL);
                write_be64(ord.wire.data(), hdr);
                write_be64(ord.wire.data() + 8, parsed.seq_num);
                write_be64(ord.wire.data() + 16, static_cast<std::uint64_t>(out_px));
                write_be64(ord.wire.data() + 24, static_cast<std::uint64_t>(out_qty));
                if (stats.orders_sent < out_buf.size()) {
                    out_buf[stats.orders_sent] = ord;
                }
                stats.wire_hash = stats.wire_hash * 1315423911ULL + fnv1a_32(ord.wire);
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
                    audit_ring[audit_idx & audit_mask] = rec;
                    ++audit_idx;
                }
            }
        }

        if (record_cycles) samples.push_back(static_cast<double>(tira::asm_util::rdtsc_end() - t0));
    }

    stats.final_position = position;
    if (record_cycles) stats.tick_cycles = tira::asm_util::summarize_cycles(std::move(samples));
    return stats;
}

}  // namespace baseline
}  // namespace w52
