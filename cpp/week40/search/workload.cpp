// The questions for the search, the check of its answers, and its goal.
#include <algorithm>
#include <format>
#include <vector>

#include "load.hpp"
#include "search.hpp"
#include "system.hpp"

namespace w40 {

void ask_search(std::span<SearchRequest> requests, std::uint64_t seed) {
    const w24::Vectors queries = w24::sift_like(requests.size(), seed);
    for (std::size_t i = 0; i < requests.size(); ++i) std::ranges::copy_n(queries[i], dimension, requests[i].question.vector.begin());
}

double recall_of(std::span<const SearchRequest> requests, const w24::Vectors& data, std::size_t sample) {
    std::vector<const SearchRequest*> chosen;
    const std::size_t step = std::max<std::size_t>(1, requests.size() / std::max<std::size_t>(sample, 1));
    for (std::size_t i = 0; i < requests.size(); i += step)
        if (requests[i].status() == Status::answered) chosen.push_back(&requests[i]);
    if (chosen.empty()) return 1;

    w24::Vectors queries(chosen.size(), dimension);
    w24::Results results;
    for (std::size_t i = 0; i < chosen.size(); ++i) {
        std::ranges::copy(chosen[i]->question.vector, queries[i]);
        const auto& near = chosen[i]->answer.near;
        results.emplace_back(near.begin(), near.end());
    }
    return w24::recall(results, w24::ground_truth(data, queries, neighbours), neighbours);
}

std::string check_search(std::span<const SearchRequest> requests, const w24::Vectors& data) {
    for (const SearchRequest& r : requests) {
        if (r.status() != Status::answered) continue;
        const auto& near = r.answer.near;
        for (std::size_t i = 0; i < near.size(); ++i) {
            if (near[i].id >= data.n) return std::format("the answer has vector {}, but there are only {} vectors", near[i].id, data.n);
            if (i > 0 && !(near[i - 1] < near[i])) return "the vectors of an answer are not sorted, or one of them comes two times";
            std::uint32_t distance = 0;
            for (std::size_t d = 0; d < dimension; ++d) {
                const int x = r.question.vector[d] - data[near[i].id][d];
                distance += static_cast<std::uint32_t>(x * x);
            }
            if (distance != near[i].distance) return std::format("the distance to vector {} is {}, not {}", near[i].id, distance, near[i].distance);
        }
    }
    return {};
}

namespace {

class SearchWorkload {
public:
    using Service = SearchService;

    std::unique_ptr<Service> start(const Options& options) {
        SearchOptions o;
        o.threads = options.threads;
        return make_search(data_, o);
    }
    void ask(std::span<SearchRequest> requests, std::span<const std::uint64_t>, std::uint64_t seed) { ask_search(requests, seed); }
    std::string check(std::span<const SearchRequest> requests) {
        if (std::string wrong = check_search(requests, data_); !wrong.empty()) return wrong;
        const double recall = recall_of(requests, data_, 2000);
        return recall < smallest_recall ? std::format("recall@10 is only {:.3f}, and it must be {:.2f}", recall, smallest_recall) : std::string();
    }

private:
    w24::Vectors data_ = w24::sift_like(100'000, 40);
};

}  // namespace

void add_search(std::vector<System>& systems) {
    systems.push_back({.name = "search",
                       .what = "the HNSW index of week 24: the 10 nearest of 100,000 vectors, with a recall of 0.95",
                       .goal = {.rate = 40'000, .p99_ms = 2},  // provisional
                       .load = [] { return std::make_unique<BenchOf<SearchWorkload>>(); }});
}

}  // namespace w40
