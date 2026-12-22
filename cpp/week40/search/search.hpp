// Week 40: the vector search of week 24 as a service. This file says what the
// service must do, and workload.cpp checks it. Both are given, and the grader
// uses its own copies. How the service does it is in systems/search.
#pragma once
#include <array>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string>

#include "../week24/vectors.hpp"
#include "service.hpp"

namespace w40 {

inline constexpr std::size_t dimension = 128;  // the bytes of a vector
inline constexpr std::size_t neighbours = 10;  // that a search must find

struct SearchQuestion {
    std::array<std::uint8_t, dimension> vector{};
};

struct SearchAnswer {
    std::array<w24::Neighbor, neighbours> near{};  // the nearest one first
};

// The contract:
//  * An answer has 10 different vectors of the data, with their right squared
//    distances, sorted with operator< of w24::Neighbor.
//  * The search is approximate. Over all requests of a run, recall@10 is at least
//    `smallest_recall`: on average, 9.5 of the 10 true nearest neighbours are there.
//  * The service answers from its index. It does not keep old answers: no
//    question comes a second time.
//  * The service starts at most options.threads threads. To build the index, it
//    can use as many threads as it wants, but they end before the first request.
using SearchService = Service<SearchQuestion, SearchAnswer>;
using SearchRequest = SearchService::Request;

inline constexpr double smallest_recall = 0.95;

struct SearchOptions : Options {};

// Defined in systems/search: a service that has built its index. The vectors stay
// where they are until the service has ended.
std::unique_ptr<SearchService> make_search(const w24::Vectors& data, const SearchOptions& options);

// New questions: vectors that look like the data, but are not in it.
void ask_search(std::span<SearchRequest> requests, std::uint64_t seed);

// The recall of the answers. It compares at most `sample` of them with the true
// neighbours, because it has to look at all vectors for each one.
double recall_of(std::span<const SearchRequest> requests, const w24::Vectors& data, std::size_t sample);

// An empty string if all answers are right, or what is wrong with the first bad
// one. It does not look at the recall.
std::string check_search(std::span<const SearchRequest> requests, const w24::Vectors& data);

}  // namespace w40
