// The questions for the store, the check of its answers, and its goal.
#include <algorithm>
#include <cstring>
#include <format>
#include <iterator>

#include "load.hpp"
#include "store.hpp"
#include "system.hpp"
#include "zipf.hpp"

namespace w40 {

std::string value_of(std::uint64_t key, std::uint64_t number) {
    Random random(key * 0x9E3779B97F4A7C15ULL ^ number);
    std::string value(80 + random.below(41), '\0');
    std::memcpy(value.data(), &number, 8);
    for (std::size_t i = 8; i < value.size(); i += 8) {
        const std::uint64_t x = random();
        std::memcpy(value.data() + i, &x, std::min<std::size_t>(8, value.size() - i));
    }
    return value;
}

std::uint64_t number_of(std::uint64_t key, std::string_view value) {
    if (value.size() < 8) return nothing;
    std::uint64_t number = 0;
    std::memcpy(&number, value.data(), 8);
    return value == value_of(key, number) ? number : nothing;
}

std::uint64_t ask_store(std::span<StoreRequest> requests, const StoreOptions& options, std::uint64_t seed, std::uint64_t first) {
    const Zipf popular(options.keys);
    Random random(seed);
    for (StoreRequest& r : requests) {
        StoreQuestion& q = r.question;
        // 7919 is a prime, so the popular keys lie all over the key range.
        q.key = popular(random) * 7919 % options.keys;
        const std::uint64_t dice = random.below(100);
        q.kind = dice < 50 ? StoreQuestion::Kind::get : dice < 95 ? StoreQuestion::Kind::put : StoreQuestion::Kind::del;
        if (q.kind == StoreQuestion::Kind::put) q.value = value_of(q.key, first++);
    }
    return first;
}

// ---------------------------------------------------------------- The check
//
// Nobody knows the exact moment at which a write took effect: only that it lies
// between the time when the write was sent and the time of its answer. So we say
// that write a is before write b only if a had its answer when b was sent. A get
// is wrong if it found a, although some write b came after a and had its answer
// before the get was sent.

std::string StoreHistory::check_key(std::span<const Read> reads, std::span<Write> writes) {
    const std::uint64_t key = writes[0].key;
    std::ranges::sort(writes, {}, &Write::number);  // the deletes are at the end
    const auto put = [&](std::uint64_t number) {
        const auto w = std::ranges::lower_bound(writes, number, {}, &Write::number);
        return w != writes.end() && w->number == number ? &*w : nullptr;
    };
    // If a get saw a put, then this put took effect before the get had its answer.
    for (const Read& r : reads) {
        if (r.number == nothing) continue;
        Write* w = put(r.number);
        if (!w) return std::format("get {} found the value of a put that was rejected", key);
        if (w->sent > r.done) return std::format("get {} found a value before its put was sent", key);
        w->done = std::min(w->done, r.done);
    }

    // sent_before[i]: of the i writes that were done first, when was the last one sent?
    std::vector<Write> by_done(writes.begin(), writes.end());
    std::ranges::sort(by_done, {}, &Write::done);
    std::vector<std::uint64_t> sent_before{0};
    for (const Write& w : by_done) sent_before.push_back(std::max(sent_before.back(), w.sent));

    // The deletes by the time when they were sent, and of the first i of them, when was the last one done?
    std::vector<Write> deletes;
    std::ranges::copy_if(writes, std::back_inserter(deletes), [](const Write& w) { return w.number == nothing; });
    std::ranges::sort(deletes, {}, &Write::sent);
    std::vector<std::uint64_t> done_before{0};
    for (const Write& w : deletes) done_before.push_back(std::max(done_before.back(), w.done));

    for (const Read& r : reads) {
        std::uint64_t done = 0;  // the state that the get found began at this time, or before it
        if (r.number == nothing) {
            const auto n = std::ranges::upper_bound(deletes, r.done, {}, &Write::sent) - deletes.begin();
            if (n == 0) return std::format("get {} found nothing, but nobody has deleted the key", key);
            done = done_before[static_cast<std::size_t>(n)];
        } else {
            done = put(r.number)->done;
        }
        const auto n = std::ranges::lower_bound(by_done, r.sent, {}, &Write::done) - by_done.begin();
        if (sent_before[static_cast<std::size_t>(n)] > done) return std::format("get {} found an old state, although a later write had its answer", key);
    }
    return {};
}

std::string StoreHistory::check(std::span<const StoreRequest> requests) {
    std::vector<Read> reads;
    for (const StoreRequest& r : requests) {
        if (r.status() != Status::answered) continue;
        const StoreQuestion& q = r.question;
        switch (q.kind) {
            case StoreQuestion::Kind::get: {
                const std::uint64_t number = r.answer.found ? number_of(q.key, r.answer.value) : nothing;
                if (r.answer.found && number == nothing) return std::format("get {} found a value that nobody has written", q.key);
                reads.push_back({q.key, number, r.sent, r.finished});
                break;
            }
            case StoreQuestion::Kind::put: writes_.push_back({q.key, number_of(q.key, q.value), r.sent, r.finished}); break;
            case StoreQuestion::Kind::del: writes_.push_back({q.key, nothing, r.sent, r.finished}); break;
            case StoreQuestion::Kind::restart: break;
        }
    }
    std::ranges::sort(writes_, {}, &Write::key);
    std::ranges::sort(reads, {}, &Read::key);

    std::vector<Write> writes;
    for (auto r = reads.begin(); r != reads.end();) {
        const std::uint64_t key = r->key;
        const auto end = std::ranges::upper_bound(r, reads.end(), key, {}, &Read::key);
        const auto same = std::ranges::equal_range(writes_, key, {}, &Write::key);
        writes.assign(same.begin(), same.end());
        writes.push_back({key, key < keys_ ? 0 : nothing, 0, 0});  // how the store starts
        if (std::string wrong = check_key(std::span(r, end), writes); !wrong.empty()) return wrong;
        r = end;
    }
    return {};
}

namespace {

class StoreWorkload {
public:
    using Service = StoreService;

    std::unique_ptr<Service> start(const Options& options) {
        store_.threads = options.threads;
        history_ = StoreHistory(store_.keys);
        return make_store(store_);
    }
    void ask(std::span<StoreRequest> requests, std::span<const std::uint64_t>, std::uint64_t seed) { next_ = ask_store(requests, store_, seed, next_); }
    std::string check(std::span<const StoreRequest> requests) { return history_.check(requests); }

private:
    StoreOptions store_;
    StoreHistory history_{0};
    std::uint64_t next_ = 1;  // the number of the next put. Number 0 is the value at the start
};

}  // namespace

void add_store(std::vector<System>& systems) {
    systems.push_back({.name = "store",
                       .what = "the LSM store of week 31: 50 % gets, 45 % puts and 5 % deletes of 500,000 keys",
                       .goal = {.rate = 200'000, .p99_ms = 5},  // provisional
                       .load = [] { return std::make_unique<BenchOf<StoreWorkload>>(); }});
}

}  // namespace w40
