// Links, version 0: as somebody wrote it in an afternoon. It is correct.
#include <algorithm>
#include <fstream>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <unordered_map>

#include "dispatcher.hpp"
#include "links.hpp"

namespace w40 {

namespace {

class Links final : public LinkService {
public:
    explicit Links(const LinkOptions& o) : log_(o.log, std::ios::app) {
        if (!log_.is_open()) throw std::runtime_error("cannot open log file: " + o.log);
        for (std::size_t i = 0; i < o.links; ++i) {
            const std::string code = code_of(o.seed, i);
            links_[code] = {address_of(code), 0};
        }
        dispatcher_.emplace(std::max(1, o.threads), [this](LinkRequest& r, int) { handle(r); });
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
        r.reply();
    }

    void answer(const LinkQuestion& q, LinkAnswer& a) {
        switch (q.kind) {
            case LinkQuestion::Kind::open:
                if (const auto it = links_.find(q.code); it != links_.end()) {
                    a.found = true;
                    a.address = it->second.address;
                    ++it->second.clicks;
                    write_log(q.code);
                }
                break;
            case LinkQuestion::Kind::create: a.found = links_.try_emplace(q.code, Link{q.address, 0}).second; break;
            case LinkQuestion::Kind::clicks:
                if (const auto it = links_.find(q.code); it != links_.end()) a.found = true, a.clicks = it->second.clicks;
                break;
            case LinkQuestion::Kind::top: a.top = top_ten(); break;
        }
    }

    void write_log(const std::string& code) { log_ << now_ns() << ' ' << code << std::endl; }

    std::vector<std::pair<std::string, std::uint64_t>> top_ten() const {
        std::vector<std::pair<std::string, std::uint64_t>> all;
        for (const auto& [code, link] : links_) all.emplace_back(code, link.clicks);
        const std::size_t n = std::min<std::size_t>(all.size(), 10);
        std::ranges::partial_sort(all, all.begin() + static_cast<std::ptrdiff_t>(n),
                                  [](const auto& x, const auto& y) { return x.second > y.second || (x.second == y.second && x.first < y.first); });
        all.resize(n);
        return all;
    }

    std::mutex mutex_;  // for everything below
    std::unordered_map<std::string, Link> links_;
    std::ofstream log_;
    std::optional<Dispatcher<LinkRequest>> dispatcher_;  // the last member: its threads end before the rest goes away
};

}  // namespace

std::unique_ptr<LinkService> links_v0(const LinkOptions& options) { return std::make_unique<Links>(options); }

}  // namespace w40
