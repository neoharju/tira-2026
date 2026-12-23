// Tests of the store. They know only the contract in store.hpp.
#include <doctest/doctest.h>

#include <atomic>
#include <chrono>
#include <map>
#include <memory>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include "load.hpp"
#include "store.hpp"
#include "test_tools.hpp"

using namespace w40;
using Kind = StoreQuestion::Kind;

namespace {

// A small store with small memtables, so that it flushes and compacts often.
StoreOptions small(int threads = 8) {
    StoreOptions o;
    o.threads = threads;
    o.keys = optimized ? 20'000 : 3'000;
    o.memtable_bytes = optimized ? 256 << 10 : 64 << 10;
    return o;
}

StoreAnswer ask(StoreService& service, Kind kind, std::uint64_t key = 0, std::string value = {}) {
    StoreRequest r;
    r.question = {kind, key, std::move(value)};
    send(service, r);
    REQUIRE(r.status() == Status::answered);
    return r.answer;
}

// Reads all keys. Returns the bytes that their newest versions need in a table.
std::size_t read_all(StoreService& service, std::size_t keys, StoreHistory& history) {
    std::vector<StoreRequest> gets(keys);
    for (std::size_t k = 0; k < keys; ++k) gets[k].question = {Kind::get, k, {}};
    send_all(service, std::span(gets));
    CHECK(count(std::span<const StoreRequest>(gets), Status::rejected) == 0);
    CHECK(history.check(gets) == "");
    std::size_t bytes = 0;
    for (const StoreRequest& r : gets) bytes += r.answer.found ? 17 + r.answer.value.size() : 0;
    return bytes;
}

// A request that was sent and finished at these times, for the tests of the check itself.
StoreRequest& past(StoreRequest& r, Kind kind, std::uint64_t number, std::uint64_t sent, std::uint64_t finished) {
    r.question = {kind, 7, kind == Kind::put ? value_of(7, number) : ""};
    if (kind == Kind::get && number != nothing) r.answer = {.found = true, .value = value_of(7, number)};
    r.sent = sent;
    r.reply();
    r.finished = finished;
    return r;
}

}  // namespace

TEST_CASE("store: the check finds what is wrong, and only this") {
    struct Event {
        Kind kind;
        std::uint64_t number, sent, finished;
    };
    using enum Kind;
    const auto verdict = [](std::vector<Event> events) {
        std::vector<StoreRequest> requests(events.size());
        for (std::size_t i = 0; i < events.size(); ++i) past(requests[i], events[i].kind, events[i].number, events[i].sent, events[i].finished);
        return StoreHistory(100).check(requests) == "";
    };
    CHECK(verdict({{get, 0, 10, 20}}));                                                         // the value at the start
    CHECK(verdict({{put, 1, 10, 20}, {get, 1, 30, 40}}));                                       // the last write
    CHECK_FALSE(verdict({{put, 1, 10, 20}, {get, 0, 30, 40}}));                                 // the write is lost
    CHECK(verdict({{put, 1, 10, 50}, {get, 0, 30, 40}, {get, 1, 30, 40}}));                     // at the same time: both are right
    CHECK_FALSE(verdict({{put, 1, 10, 50}, {get, 1, 20, 25}, {get, 0, 30, 40}}));               // the state goes back
    CHECK_FALSE(verdict({{put, 1, 50, 60}, {get, 1, 30, 40}}));                                 // from the future
    CHECK_FALSE(verdict({{put, 1, 10, 20}, {put, 2, 30, 40}, {get, 1, 50, 60}}));               // an old version
    CHECK(verdict({{put, 1, 10, 35}, {put, 2, 30, 40}, {get, 1, 50, 60}}));                     // nobody knows which one was the last
    CHECK(verdict({{del, nothing, 10, 20}, {get, nothing, 30, 40}}));                           // deleted
    CHECK_FALSE(verdict({{del, nothing, 10, 20}, {get, 0, 30, 40}}));                           // it is back from the dead
    CHECK_FALSE(verdict({{del, nothing, 10, 20}, {put, 1, 30, 40}, {get, nothing, 50, 60}}));   // the put is lost
    CHECK_FALSE(verdict({{get, nothing, 10, 20}}));                                             // nobody has deleted it
    std::vector<StoreRequest> rejected(2);
    rejected[0].question = {put, 7, value_of(7, 1)};
    rejected[0].reject();
    past(rejected[1], get, 1, now_ns(), now_ns() + 1);
    CHECK(StoreHistory(100).check(rejected) != "");  // a rejected write must change nothing
}

TEST_CASE("store: one client, against a std::map, with restarts") {
    for (int threads : {4, 8}) {
        CAPTURE(threads);
        const StoreOptions o = small(threads);
        const int before = threads_before();
        std::unique_ptr<StoreService> service = make_store(o);
        CHECK(at_most_threads(before + threads));
        std::map<std::uint64_t, std::string> model;
        for (std::uint64_t k = 0; k < o.keys; ++k) model[k] = value_of(k, 0);
        Random random(static_cast<std::uint64_t>(threads));
        for (std::uint64_t i = 1; i <= (optimized ? 20'000u : 3'000u); ++i) {
            const std::uint64_t key = random.below(o.keys + 100);  // also keys that are new
            const std::uint64_t dice = random.below(1000);
            if (dice == 0) {
                ask(*service, Kind::restart);
            } else if (dice < 100) {
                ask(*service, Kind::del, key);
                model.erase(key);
            } else if (dice < 600) {
                ask(*service, Kind::put, key, model[key] = value_of(key, i));
            } else {
                const StoreAnswer a = ask(*service, Kind::get, key);
                const auto it = model.find(key);
                REQUIRE(a.found == (it != model.end()));
                if (a.found) REQUIRE(a.value == it->second);
            }
        }
    }
}

TEST_CASE("store: values of any size") {
    const StoreOptions o = small();
    std::unique_ptr<StoreService> service = make_store(o);
    for (std::size_t size : {std::size_t{0}, std::size_t{1}, std::size_t{4096}, o.memtable_bytes + 1}) {
        ask(*service, Kind::put, 5, std::string(size, 'x'));
        CHECK(ask(*service, Kind::get, 5).found);
        CHECK(ask(*service, Kind::get, 5).value.size() == size);
        ask(*service, Kind::restart);
        CHECK(ask(*service, Kind::get, 5).value == std::string(size, 'x'));
    }
    const std::uint64_t last = ~std::uint64_t{0};
    CHECK_FALSE(ask(*service, Kind::get, last).found);
    ask(*service, Kind::put, last, "the largest key");
    CHECK(ask(*service, Kind::get, last).value == "the largest key");
}

TEST_CASE("store: a client finds what it has just written, also after a restart") {
    // An answer that goes out too early is wrong only for a moment. So each client asks again without a pause.
    const StoreOptions o = small();
    const std::unique_ptr<StoreService> service = make_store(o);
    const auto at_once = [&](StoreQuestion question) {
        StoreRequest r;
        r.question = std::move(question);
        r.planned = r.sent = now_ns();
        service->submit(r);
        while (!r.done()) std::this_thread::yield();
        return r.answer;
    };
    std::atomic<int> lost{0};
    std::vector<std::jthread> clients;
    for (std::uint64_t c = 0; c < 8; ++c)
        clients.emplace_back([&, c] {
            for (std::uint64_t i = 1; i <= (optimized ? 10'000u : 500u); ++i) {
                const std::uint64_t key = 8 * (i % 100) + c;  // no other client writes this key
                const std::string value = value_of(key, i);
                at_once({Kind::put, key, value});
                if (i % 50 == 0) at_once({Kind::restart, 0, {}});
                lost += at_once({Kind::get, key, {}}).value != value;
            }
        });
    clients.clear();  // joins
    CHECK(lost == 0);
}

TEST_CASE("store: large values, so that the tables change all the time") {
    // About twenty of these writes fill a memtable. So the next one is often full while an older one is still on its way
    // to a table, or while a compaction runs. A store that does both at the same time must not lose one of the results.
    const StoreOptions o = small();
    const std::unique_ptr<StoreService> service = make_store(o);
    const std::uint64_t keys = optimized ? 1'000 : 200;
    const auto large = [](std::uint64_t key, std::uint64_t round) { return std::to_string(round) + std::string(2'000, static_cast<char>('a' + key % 26)); };
    for (std::uint64_t round = 1; round <= (optimized ? 30u : 6u); ++round) {
        std::vector<StoreRequest> puts(keys), gets(keys);
        for (std::uint64_t k = 0; k < keys; ++k) puts[k].question = {Kind::put, k, large(k, round)}, gets[k].question = {Kind::get, k, {}};
        send_all(*service, std::span(puts), 10);
        if (round % 3 == 0) ask(*service, Kind::restart);
        send_all(*service, std::span(gets), 10);
        std::size_t lost = 0;
        for (std::uint64_t k = 0; k < keys; ++k) lost += gets[k].answer.value != large(k, round);
        CAPTURE(round);
        REQUIRE(lost == 0);
    }
}

TEST_CASE("store: stress with restarts, and the tables stay compact") {
    for (int threads : {4, 8}) {
        CAPTURE(threads);
        const StoreOptions o = small(threads);
        std::unique_ptr<StoreService> service = make_store(o);
        StoreHistory history(o.keys);
        std::uint64_t next = 1;
        for (std::uint64_t round = 0; round < 3; ++round) {
            std::vector<StoreRequest> requests(optimized ? 60'000 : 5'000);
            next = ask_store(std::span(requests), o, 100 + round, next);
            for (std::size_t i = 500; i < requests.size(); i += 5'000) requests[i].question = {Kind::restart, 0, {}};
            send_all(*service, std::span(requests), 10);  // always_accepted requests on their way
            CHECK(count(std::span<const StoreRequest>(requests), Status::rejected) == 0);
            CHECK(history.check(requests) == "");
        }
        ask(*service, Kind::restart);
        const std::size_t newest = read_all(*service, o.keys, history);
        std::size_t tables = 0;
        for (int tries = 0; tries < 500; ++tries) {  // the compactions can still be on their way
            tables = ask(*service, Kind::restart).table_bytes;
            if (tables <= 3 * newest) break;
            std::this_thread::sleep_for(std::chrono::milliseconds(20));
        }
        CHECK(tables <= 3 * newest);
        CHECK(tables + 2 * o.memtable_bytes >= newest);  // and nearly all data is in them
        CHECK(read_all(*service, o.keys, history) == newest);
    }
}

TEST_CASE("store: a service that ends answers or rejects everybody") {
    const StoreOptions o = small();
    check_shutdown([&] { return make_store(o); }, [&](std::span<StoreRequest> requests) { ask_store(requests, o, 9, 1); }, optimized ? 20'000 : 2'000);
}
