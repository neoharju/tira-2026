// Links, version 5: the queue has a limit.
//
// If more requests come than the service can answer, a queue without a limit
// only collects requests whose clients have gone away long ago. Now the
// dispatcher rejects a request at once when o.queue_limit others wait. This is
// the only difference from version 4.
#include <algorithm>
#include <array>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <unordered_map>

#include "links.hpp"
#include "parts.hpp"

namespace w40 {

namespace {

class Links final : public LinkService {
public:
    explicit Links(const LinkOptions& o) : log_(o.log, o.threads >= 2), background_page_(o.threads >= 3) {
        for (std::size_t i = 0; i < o.links; ++i) {
            const std::string code = code_of(o.seed, i);
            shard_of(code).links[code] = {address_of(code), 0};
        }
        page_ = make_page();
        if (background_page_) page_thread_ = std::jthread([this](const std::stop_token& stop) { keep_page_fresh(stop); });
        const int workers = background_page_ ? o.threads - 2 : 1;
        dispatcher_.emplace(workers, [this](Batch batch, int) { handle(batch); }, o.queue_limit);
    }
    void submit(LinkRequest& r) override { dispatcher_->push(r); }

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
            a.top = *page();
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

    using Page = std::shared_ptr<const std::vector<Popular>>;

    Page make_page() {
        TopTen best;
        for (Shard& s : shards_) {
            const std::lock_guard lock(s.mutex);
            for (const auto& [code, link] : s.links) best.see(code, link.clicks);
        }
        return std::make_shared<const std::vector<Popular>>(best.list());
    }
    Page page() {
        if (!background_page_) return make_page();
        const std::lock_guard lock(page_mutex_);
        return page_;
    }
    void keep_page_fresh(const std::stop_token& stop) {
        name_thread("top ten");
        std::condition_variable_any wake;
        while (!stop.stop_requested()) {
            {
                std::unique_lock lock(page_mutex_);
                if (wake.wait_for(lock, stop, std::chrono::milliseconds(250), [] { return false; }) || stop.stop_requested()) return;
            }
            Page fresh = make_page();
            const std::lock_guard lock(page_mutex_);
            page_ = std::move(fresh);
        }
    }

    LogWriter log_;
    bool background_page_ = true;
    std::array<Shard, 64> shards_;
    std::mutex page_mutex_;  // for page_: the pointer, not the page
    Page page_;
    std::jthread page_thread_;
    std::optional<BatchDispatcher<LinkRequest>> dispatcher_;  // the last member: its threads end before the rest goes away
};

}  // namespace

std::unique_ptr<LinkService> links_v5(const LinkOptions& options) { return std::make_unique<Links>(options); }

}  // namespace w40
