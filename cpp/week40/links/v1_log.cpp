// Links, version 1: the log has its own thread.
//
// In version 0, a worker writes its line to the file while it has the only lock:
// a system call inside the critical section. Now a worker gives the lock back,
// copies the line into a buffer, and a thread writes the buffer to the file.
#include <algorithm>
#include <mutex>
#include <optional>
#include <unordered_map>

#include "dispatcher.hpp"
#include "links.hpp"
#include "parts.hpp"

namespace w40 {

namespace {

class Links final : public LinkService {
public:
    explicit Links(const LinkOptions& o) : log_(o.log, o.threads >= 2) {
        for (std::size_t i = 0; i < o.links; ++i) {
            const std::string code = code_of(o.seed, i);
            links_[code] = {address_of(code), 0};
        }
        dispatcher_.emplace(std::max(1, o.threads - 1), [this](LinkRequest& r, int) { handle(r); });
    }
    void submit(LinkRequest& r) override { dispatcher_->push(r); }

private:
    struct Link {
        std::string address;
        std::uint64_t clicks = 0;
    };

    void handle(LinkRequest& r) {
        {
            const std::lock_guard lock(mutex_);
            answer(r.question, r.answer);
        }
        if (r.question.kind == LinkQuestion::Kind::open && r.answer.found) log_.add(now_ns(), r.question.code);
        r.reply();
    }

    void answer(const LinkQuestion& q, LinkAnswer& a) {
        switch (q.kind) {
            case LinkQuestion::Kind::open:
                if (const auto it = links_.find(q.code); it != links_.end()) {
                    a.found = true;
                    a.address = it->second.address;
                    ++it->second.clicks;
                }
                break;
            case LinkQuestion::Kind::create: a.found = links_.try_emplace(q.code, Link{q.address, 0}).second; break;
            case LinkQuestion::Kind::clicks:
                if (const auto it = links_.find(q.code); it != links_.end()) a.found = true, a.clicks = it->second.clicks;
                break;
            case LinkQuestion::Kind::top: a.top = top_ten(); break;
        }
    }

    std::vector<Popular> top_ten() const {
        std::vector<Popular> all;
        for (const auto& [code, link] : links_) all.emplace_back(code, link.clicks);
        const std::size_t n = std::min<std::size_t>(all.size(), 10);
        std::ranges::partial_sort(all, all.begin() + static_cast<std::ptrdiff_t>(n), more_popular);
        all.resize(n);
        return all;
    }

    LogWriter log_;
    std::mutex mutex_;  // for links_
    std::unordered_map<std::string, Link> links_;
    std::optional<Dispatcher<LinkRequest>> dispatcher_;  // the last member: its threads end before the rest goes away
};

}  // namespace

std::unique_ptr<LinkService> links_v1(const LinkOptions& options) { return std::make_unique<Links>(options); }

}  // namespace w40
