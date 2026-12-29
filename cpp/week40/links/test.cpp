// Tests of the worked example: all versions keep the same contract.
#include <doctest/doctest.h>

#include <algorithm>
#include <chrono>
#include <filesystem>
#include <format>
#include <fstream>
#include <map>
#include <set>
#include <string>
#include <thread>
#include <vector>

#include "links.hpp"
#include "load.hpp"
#include "parts.hpp"
#include "test_tools.hpp"

using namespace w40;

namespace {

struct SmallSetup {
    TempLogDir dir;
    LinkOptions o;
    explicit SmallSetup(int version, int threads = 8) : dir(std::format("w40-test-{}-", version)) {
        o.threads = threads;
        o.links = optimized ? 20'000 : 2'000;
        o.log = dir.file("links.log");
    }
};

LinkAnswer ask(LinkService& service, LinkQuestion::Kind kind, const std::string& code = {}, const std::string& address = {}) {
    LinkRequest r;
    r.question = {kind, code, address};
    send(service, r);
    REQUIRE(r.status() == Status::answered);
    return r.answer;
}

std::map<std::string, std::uint64_t> clicks_in(const std::string& log) {
    std::map<std::string, std::uint64_t> clicks;
    std::ifstream in(log);
    for (std::string line; std::getline(in, line);) {
        const std::size_t space = line.find(' ');
        REQUIRE(space != std::string::npos);
        REQUIRE(line.size() == space + 8);  // a complete line: a time, a space and 7 letters
        ++clicks[line.substr(space + 1)];
    }
    return clicks;
}

// The clicks that must be in the log.
std::map<std::string, std::uint64_t> clicks_of(const std::vector<LinkRequest>& requests) {
    std::map<std::string, std::uint64_t> clicks;
    for (const LinkRequest& r : requests)
        if (r.question.kind == LinkQuestion::Kind::open && r.answer.found) ++clicks[r.question.code];
    return clicks;
}

}  // namespace

TEST_CASE("links: codes are unique, and look random") {
    std::set<std::string> codes;
    for (std::uint64_t i = 0; i < 20'000; ++i) codes.insert(code_of(40, i));
    CHECK(codes.size() == 20'000);
    CHECK(std::ranges::all_of(codes, [](const std::string& c) { return c.size() == 7; }));
    std::set<char> first;
    for (const std::string& c : codes) first.insert(c[0]);
    CHECK(first.size() == 62);
}

TEST_CASE("links: open, create, clicks and top") {
    using enum LinkQuestion::Kind;
    for (int v = 0; v < static_cast<int>(link_versions.size()); ++v) {
        CAPTURE(v);
        const MakeLinks make = link_versions[static_cast<std::size_t>(v)];
        const SmallSetup setup(v);
        const LinkOptions& o = setup.o;
        const int before = threads_before();
        std::unique_ptr<LinkService> service = make(o);
        CHECK(at_most_threads(before + o.threads));
        const std::string first = code_of(o.seed, 0), fresh = code_of(o.seed, o.links);
        CHECK(ask(*service, open, first).address == address_of(first));
        CHECK_FALSE(ask(*service, open, fresh).found);
        CHECK(ask(*service, create, fresh, "https://a.example/").found);
        CHECK_FALSE(ask(*service, create, fresh, "https://b.example/").found);
        CHECK(ask(*service, open, fresh).address == "https://a.example/");
        CHECK_FALSE(ask(*service, clicks, code_of(o.seed, 999'999)).found);

        // Link 100 + i gets 20 - i clicks, so the top ten is known.
        for (std::uint64_t i = 0; i < 12; ++i)
            for (std::uint64_t k = i; k < 20; ++k) ask(*service, open, code_of(o.seed, 100 + i));
        const auto known = [&] {
            const LinkAnswer page = ask(*service, top);
            REQUIRE(page.top.size() == 10);
            for (std::uint64_t i = 0; i < 10; ++i)
                if (page.top[i] != std::pair(code_of(o.seed, 100 + i), 20 - i)) return false;
            return ask(*service, clicks, code_of(o.seed, 111)).clicks == 9;
        };
        for (int tries = 0; tries < 200 && !known(); ++tries) std::this_thread::sleep_for(std::chrono::milliseconds(50));
        CHECK(known());  // the counters can be late, but in the end they are right
        service.reset();
    }
}

TEST_CASE("links: honors options.threads cap for 1, 2, 4, and 8 threads") {
    using enum LinkQuestion::Kind;
    for (int v = 0; v < static_cast<int>(link_versions.size()); ++v) {
        for (const int threads : {1, 2, 4, 8}) {
            CAPTURE(v);
            CAPTURE(threads);
            SmallSetup setup(v, threads);
            setup.o.links = 100;
            const int before = threads_before();
            std::unique_ptr<LinkService> service = link_versions[static_cast<std::size_t>(v)](setup.o);
            CHECK(at_most_threads(before + threads));
            const std::string code = code_of(setup.o.seed, 0);
            CHECK(ask(*service, open, code).address == address_of(code));
            CHECK(ask(*service, top).top.size() == 10);
            service.reset();
            CHECK(clicks_in(setup.o.log)[code] == 1);
        }
    }
}

TEST_CASE("links: no click is lost under stress, and each click is in the log") {
    using enum LinkQuestion::Kind;
    for (int v = 0; v < static_cast<int>(link_versions.size()); ++v) {
        CAPTURE(v);
        const MakeLinks make = link_versions[static_cast<std::size_t>(v)];
        const SmallSetup setup(v);
        const LinkOptions& o = setup.o;
        std::unique_ptr<LinkService> service = make(o);
        std::vector<LinkRequest> requests(optimized ? 60'000 : 6'000);
        const std::vector<std::uint64_t> arrivals(requests.size());
        std::uint64_t created = 0;
        const std::vector<bool> known = ask_links(std::span(requests), arrivals, o, 5, created);
        for (std::size_t i = 777; i < requests.size(); i += 777) requests[i].question = {top, {}, {}};
        send_all(*service, std::span(requests));
        CHECK(count(std::span<const LinkRequest>(requests), Status::rejected) == 0);
        CHECK(check_links(requests, known) == "");

        const std::map<std::string, std::uint64_t> expected = clicks_of(requests);
        const auto all_counted = [&] {
            std::vector<LinkRequest> counters(expected.size());
            for (auto r = counters.begin(); const auto& [code, n] : expected) (r++)->question = {clicks, code, {}};
            send_all(*service, std::span(counters));
            for (auto r = counters.begin(); const auto& [code, n] : expected)
                if ((r++)->answer.clicks != n) return false;
            return true;
        };
        for (int tries = 0; tries < 200 && !all_counted(); ++tries) std::this_thread::sleep_for(std::chrono::milliseconds(50));
        CHECK(all_counted());
        service.reset();
        CHECK(clicks_in(o.log) == expected);
    }
}

TEST_CASE("links: the last clicks are in the log too when the service ends") {
    for (int v = 0; v < static_cast<int>(link_versions.size()); ++v) {
        CAPTURE(v);
        for (std::uint64_t round = 0; round < 3; ++round) {
            const SmallSetup setup(v);
            const LinkOptions& o = setup.o;
            std::unique_ptr<LinkService> service = link_versions[static_cast<std::size_t>(v)](o);
            std::vector<LinkRequest> requests(500);
            std::uint64_t created = 0;
            ask_links(std::span(requests), std::vector<std::uint64_t>(requests.size()), o, 8 + round, created);
            send_all(*service, std::span(requests));
            service.reset();  // at once: the last lines can still be in a buffer
            CHECK(clicks_in(o.log) == clicks_of(requests));
        }
    }
}

TEST_CASE("links: a service that ends answers or rejects everybody") {
    for (int v = 0; v < static_cast<int>(link_versions.size()); ++v) {
        CAPTURE(v);
        const MakeLinks make = link_versions[static_cast<std::size_t>(v)];
        const SmallSetup setup(v);
        const LinkOptions& o = setup.o;
        std::uint64_t created = 0;
        check_shutdown([&] { return make(o); },
                       [&](std::span<LinkRequest> requests) { ask_links(requests, std::vector<std::uint64_t>(requests.size()), o, 6, created); }, 3000);
    }
}

TEST_CASE("links: with too many requests, version 5 rejects some and answers the others") {
    SmallSetup setup(5);
    setup.o.queue_limit = 1000;
    const LinkOptions& o = setup.o;
    std::unique_ptr<LinkService> service = links_v5(o);
    std::vector<LinkRequest> requests(optimized ? 200'000 : 20'000);
    std::uint64_t created = 0;
    const std::vector<bool> known = ask_links(std::span(requests), std::vector<std::uint64_t>(requests.size()), o, 7, created);
    std::vector<std::jthread> clients;  // four clients that do not wait for anything
    for (std::size_t c = 0; c < 4; ++c)
        clients.emplace_back([&, c] {
            for (std::size_t i = c; i < requests.size(); i += 4) service->submit(requests[i]);
        });
    clients.clear();
    wait_for_all(std::span(requests));
    CHECK(count(std::span<const LinkRequest>(requests), Status::answered) >= 1000);
    CHECK(check_links(requests, known) == "");
    service.reset();
}
