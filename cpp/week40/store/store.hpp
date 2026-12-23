// Week 40: the key-value store of week 31 as a service. This file says what the
// service must do, and workload.cpp checks it. Both are given, and the grader
// uses its own copies. How the service does it is in systems/store.
#pragma once
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string>
#include <string_view>
#include <vector>

#include "service.hpp"

namespace w40 {

struct StoreQuestion {
    enum class Kind : std::uint8_t {
        get,     // the value of `key`
        put,     // write `value`
        del,     // the key has no value any more
        restart  // as after a crash: forget the memtables, and build them again from the log
    };
    Kind kind = Kind::get;
    std::uint64_t key = 0;
    std::string value;
};

struct StoreAnswer {
    bool found = false;  // get: the key has a value
    std::string value;   // get: this value
    std::size_t table_bytes = 0;  // restart: the bytes of all tables
};

// The contract:
//  * A get finds what the last write of its key left: the value of a put, or
//    nothing after a delete. A write counts from its answer on. While it is on
//    its way, a get can see the old state or the new one, but after one get has
//    seen the new state, no later get sees the old one.
//  * A put or a delete is in the log before its answer, so a restart loses
//    nothing that was answered. The log is in memory, as in week 31.
//  * A rejected write changes nothing.
//  * It stays an LSM store. The memtables that take writes have together about
//    options.memtable_bytes at most, and all older data is in tables of week 31.
//    It compacts the tables: soon after the last write, they have at most three
//    times the bytes of the newest version of each key.
//  * The service starts at most options.threads threads.
using StoreService = Service<StoreQuestion, StoreAnswer>;
using StoreRequest = StoreService::Request;

struct StoreOptions : Options {
    std::size_t keys = 500'000;            // the store starts with the keys 0 ... keys - 1
    std::size_t memtable_bytes = 4 << 20;  // memtables on their way to a table do not count
};

// The value of `key` that the put with this number writes: 80 to 120 bytes. The
// store starts with value_of(key, 0). The number is in the value, so the check
// sees which put a get has found.
std::string value_of(std::uint64_t key, std::uint64_t number);

// The number of the put that wrote this value, or `nothing` if no put wrote it.
inline constexpr std::uint64_t nothing = ~std::uint64_t{0};
std::uint64_t number_of(std::uint64_t key, std::string_view value);

// Defined in systems/store: a service that has loaded its keys.
std::unique_ptr<StoreService> make_store(const StoreOptions& options);

// The questions of one run: 50 % gets, 45 % puts and 5 % deletes. Some keys are
// much more popular than others (Zipf). The puts have the numbers `first`,
// first + 1, ... The function returns the next free number.
std::uint64_t ask_store(std::span<StoreRequest> requests, const StoreOptions& options, std::uint64_t seed, std::uint64_t first);

// Checks the gets of a service against all writes that it got, also over
// several runs. It reports only what is wrong for certain.
class StoreHistory {
public:
    explicit StoreHistory(std::size_t keys) : keys_(keys) {}
    // Adds the finished requests of a run and checks its gets. An empty string if
    // all is right, or what is wrong with the first bad answer.
    std::string check(std::span<const StoreRequest> requests);

private:
    struct Write {
        std::uint64_t key, number;  // number: which value it wrote, or `nothing` for a delete
        std::uint64_t sent, done;   // it took effect between these two times
    };
    struct Read {
        std::uint64_t key, number, sent, done;
    };
    static std::string check_key(std::span<const Read> reads, std::span<Write> writes);
    std::size_t keys_;
    std::vector<Write> writes_;
};

}  // namespace w40
