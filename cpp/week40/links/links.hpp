// Week 40: the worked example of the chapter, a service that makes short links.
//
// Somebody gives us a long address, and we give back a short code: 7 letters
// and digits. Later, people open the short link, and the service sends them to
// the long address. It also counts how often each link was opened, and it writes
// a line into a log for each click, because the owners of the links pay for this.
//
// The folder has the service in six versions, from v0 (as somebody wrote it in
// an afternoon) to v5. Each version changes one thing, and the chapter tells why:
//   diff links/v0_start.cpp links/v1_log.cpp
#pragma once
#include <array>
#include <cstdint>
#include <memory>
#include <span>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "service.hpp"

namespace w40 {

struct LinkQuestion {
    enum class Kind : std::uint8_t {
        open,    // somebody clicked: give the address of `code`, and count the click
        create,  // make `code` point to `address`
        clicks,  // how often was `code` opened?
        top      // the ten links with the most clicks
    };
    Kind kind = Kind::open;
    std::string code;
    std::string address;
};

struct LinkAnswer {
    bool found = false;        // open, clicks: the code exists. create: the code was free, and now it is ours
    std::string address;       // open
    std::uint64_t clicks = 0;  // clicks
    std::vector<std::pair<std::string, std::uint64_t>> top;  // top: most clicks first, and equal links by code
};

// The contract, for all versions:
//  * open finds each link whose create was answered before the open was sent.
//  * The counters can be late, but no click is lost: `clicks` and `top` know a
//    click at most one second after its answer.
//  * Each click gives one line "<time> <code>\n" in the log, at most one second
//    after its answer, and at the latest when the service ends. The lines can be
//    in any sequence.
//  * The service starts at most options.threads threads.
using LinkService = Service<LinkQuestion, LinkAnswer>;
using LinkRequest = LinkService::Request;

struct LinkOptions : Options {
    std::size_t links = 200'000;   // the links that exist when the service starts
    std::uint64_t seed = 40;       // and which ones
    std::string log = "/dev/null"; // the file for the log. The service writes to its end
    std::size_t queue_limit = 2'000;  // v5: with more requests than this in the queue, reject the next one
};

// Link number i has the code code_of(seed, i), and no two numbers below
// 10,000,000 have the same code. The address of a link follows from its code,
// so a test can check each answer.
[[nodiscard]] std::string code_of(std::uint64_t seed, std::uint64_t i);
[[nodiscard]] std::string address_of(std::string_view code);

// The versions of the chapter.
[[nodiscard]] std::unique_ptr<LinkService> links_v0(const LinkOptions& options);  // one lock around everything
[[nodiscard]] std::unique_ptr<LinkService> links_v1(const LinkOptions& options);  // the log is written by its own thread
[[nodiscard]] std::unique_ptr<LinkService> links_v2(const LinkOptions& options);  // a worker takes its share of what waits, not one request
[[nodiscard]] std::unique_ptr<LinkService> links_v3(const LinkOptions& options);  // 64 small locks in place of one
[[nodiscard]] std::unique_ptr<LinkService> links_v4(const LinkOptions& options);  // the page with the top ten is made in the background
[[nodiscard]] std::unique_ptr<LinkService> links_v5(const LinkOptions& options);  // the queue has a limit

using MakeLinks = std::unique_ptr<LinkService> (*)(const LinkOptions&);
inline constexpr std::array<MakeLinks, 6> link_versions = {links_v0, links_v1, links_v2, links_v3, links_v4, links_v5};

// Fills the requests of one run: 98 % opens, where few links get most of the
// clicks (Zipf), 1 % opens of links that do not exist, 1 % new links, and one
// time in each second the page with the ten most popular links. `created` is the
// number of links that earlier runs created; the function adds its own. Returns
// for each request if the service must find its code.
std::vector<bool> ask_links(std::span<LinkRequest> requests, std::span<const std::uint64_t> arrivals, const LinkOptions& options,
                            std::uint64_t seed, std::uint64_t& created);

// An empty string if all answers are right, or what is wrong with the first bad one.
[[nodiscard]] std::string check_links(std::span<const LinkRequest> requests, const std::vector<bool>& known);

}  // namespace w40
