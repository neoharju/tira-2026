// The worked example as a system for w40_bench and w40_sweep: links:0 ... links:5.
#include <filesystem>
#include <format>

#include "links.hpp"
#include "system.hpp"

namespace w40 {

namespace {

class LinksWorkload {
public:
    using Service = LinkService;

    explicit LinksWorkload(MakeLinks make) : make_(make) {
        links_.log = (std::filesystem::temp_directory_path() / std::format("w40-links-{:x}.log", now_ns())).string();
    }
    ~LinksWorkload() {
        std::error_code error;
        std::filesystem::remove(links_.log, error);
    }
    std::unique_ptr<Service> start(const Options& options) {
        links_.threads = options.threads;
        created_ = 0;
        std::error_code error;
        std::filesystem::remove(links_.log, error);
        return make_(links_);
    }
    void ask(std::span<LinkRequest> requests, std::span<const std::uint64_t> arrivals, std::uint64_t seed) {
        known_ = ask_links(requests, arrivals, links_, seed, created_);
    }
    std::string check(std::span<const LinkRequest> requests) const { return check_links(requests, known_); }

private:
    MakeLinks make_;
    LinkOptions links_;
    std::uint64_t created_ = 0;
    std::vector<bool> known_;
};

}  // namespace

void add_links(std::vector<System>& systems) {
    static constexpr const char* what[] = {"short links, one lock around everything", "the log has its own thread",      "a new hand-over to the workers",
                                           "64 locks in place of one",                "the top ten in the background", "the queue has a limit"};
    for (std::size_t v = 0; v < std::size(link_versions); ++v)
        systems.push_back({.name = std::format("links:{}", v),
                           .what = what[v],
                           .goal = {.rate = 200'000, .p99_ms = 2},  // provisional
                           .load = [v] { return std::make_unique<BenchOf<LinksWorkload>>(link_versions[v]); },
                           .graded = false});
}

}  // namespace w40
