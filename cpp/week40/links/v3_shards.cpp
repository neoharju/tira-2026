// Links, version 3: 64 small locks in place of one.
//
// In version 2, the page with the top ten still reads all links while it has the
// only lock, and everybody waits. Now the links are in 64 shards, and each shard
// has its own lock (week 28). The page locks one shard after the other. It may
// do that: the contract does not ask for all counters at one moment.
#include <algorithm>
#include <array>
#include <functional>
#include <mutex>
#include <unordered_map>

#include "links.hpp"
#include "parts.hpp"

namespace w40 {

namespace {

class Links final : public LinkService {
public:
    explicit Links(const LinkOptions& o) : log_(o.log), dispatcher_(std::max(1, o.threads - 1), [this](Batch batch, int) { handle(batch); }) {
        for (std::size_t i = 0; i < o.links; ++i) {
            const std::string code = code_of(o.seed, i);
            Shard& s = shard_of(code);
            const std::lock_guard lock(s.mutex);
            s.links[code] = {address_of(code), 0};
        }
    }
    void submit(LinkRequest& r) override { dispatcher_.push(r); }

private:
    struct Link {
        std::string address;
        std::uint64_t clicks = 0;
    };
    struct alignas(64) Shard {  // the locks of two shards are not on the same cache line
        std::mutex mutex;       // for `links`
        std::unordered_map<std::string, Link> links;
    };
    using Batch = BatchDispatcher<LinkRequest>::Batch;

    // The upper bits of the hash choose the shard, because the table in the shard uses the lower ones.
    Shard& shard_of(const std::string& code) { return shards_[std::hash<std::string>{}(code) >> 58]; }

    void handle(Batch batch) {
        for (LinkRequest* r : batch) {
            answer(r->question, r->answer);
            if (r->question.kind == LinkQuestion::Kind::open && r->answer.found) log_.add(now_ns(), r->question.code);
            r->reply();
        }
    }

    void answer(const LinkQuestion& q, LinkAnswer& a) {
        if (q.kind == LinkQuestion::Kind::top) {
            a.top = top_ten();
            return;
        }
        Shard& s = shard_of(q.code);
        const std::lock_guard lock(s.mutex);
        if (q.kind == LinkQuestion::Kind::create) {
            a.found = s.links.try_emplace(q.code, Link{q.address, 0}).second;
        } else if (const auto it = s.links.find(q.code); it != s.links.end()) {
            a.found = true;
            if (q.kind == LinkQuestion::Kind::open) {
                a.address = it->second.address;
                ++it->second.clicks;
            } else {
                a.clicks = it->second.clicks;
            }
        }
    }

    std::vector<Popular> top_ten() {
        TopTen best;
        for (Shard& s : shards_) {
            const std::lock_guard lock(s.mutex);
            for (const auto& [code, link] : s.links) best.see(code, link.clicks);
        }
        return best.list();
    }

    LogWriter log_;
    std::array<Shard, 64> shards_;
    BatchDispatcher<LinkRequest> dispatcher_;  // the last member: its threads end before the rest goes away
};

}  // namespace

std::unique_ptr<LinkService> links_v3(const LinkOptions& options) { return std::make_unique<Links>(options); }

}  // namespace w40
