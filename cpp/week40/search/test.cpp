// Tests of the search. They know only the contract in search.hpp.
#include <doctest/doctest.h>

#include <algorithm>
#include <memory>
#include <utility>
#include <vector>

#include "search.hpp"
#include "test_tools.hpp"

using namespace w40;

namespace {

const w24::Vectors& data() {
    static const w24::Vectors d = w24::sift_like(optimized ? 20'000 : 2'000, 40);
    return d;
}
SearchOptions with(int threads) {
    SearchOptions o;
    o.threads = threads;
    return o;
}

}  // namespace

TEST_CASE("search: the check finds what is wrong") {
    std::vector<SearchRequest> r(1);
    ask_search(std::span(r), 1);
    w24::Vectors query(1, dimension);
    std::ranges::copy(r[0].question.vector, query[0]);
    const w24::Results truth = w24::ground_truth(data(), query, neighbours + 1);
    auto& near = r[0].answer.near;
    std::ranges::copy_n(truth[0].begin(), static_cast<std::ptrdiff_t>(neighbours), near.begin());
    r[0].reply();
    CHECK(check_search(r, data()) == "");
    CHECK(recall_of(r, data(), 1) == doctest::Approx(1));

    const auto right = near;
    near[3].distance += 1;
    CHECK(check_search(r, data()) != "");
    near = right;
    near[4] = near[3];
    CHECK(check_search(r, data()) != "");
    near = right;
    std::swap(near[0], near[9]);
    CHECK(check_search(r, data()) != "");
    near = right;
    near[9].id = static_cast<w24::Id>(data().n);
    CHECK(check_search(r, data()) != "");
    near = right;
    near[9] = truth[0][10];  // right, but not one of the ten nearest
    CHECK(check_search(r, data()) == "");
    CHECK(recall_of(r, data(), 1) == doctest::Approx(0.9));
}

TEST_CASE("search: right distances and a recall of 0.95, under stress") {
    for (int threads : {4, 8}) {
        CAPTURE(threads);
        std::vector<SearchRequest> warm(1);  // the threads of OpenMP that the check uses start here, and we count them now
        ask_search(std::span(warm), 1);
        warm[0].reply();
        recall_of(warm, data(), 1);
        const int before = threads_before();
        const std::unique_ptr<SearchService> service = make_search(data(), with(threads));
        CHECK(at_most_threads(before + threads));
        std::vector<SearchRequest> requests(optimized ? 10'000 : 1'000);
        ask_search(std::span(requests), 2);
        send_all(*service, std::span(requests), 10);  // always_accepted requests on their way
        CHECK(count(std::span<const SearchRequest>(requests), Status::rejected) == 0);
        CHECK(check_search(requests, data()) == "");
        CHECK(recall_of(requests, data(), 1000) >= smallest_recall);
    }
}

TEST_CASE("search: a vector of the data finds itself") {
    const std::unique_ptr<SearchService> service = make_search(data(), with(8));
    std::vector<SearchRequest> requests(500);
    for (std::size_t i = 0; i < requests.size(); ++i) std::ranges::copy_n(data()[i * 3], dimension, requests[i].question.vector.begin());
    send_all(*service, std::span(requests));
    CHECK(std::ranges::count_if(requests, [](const SearchRequest& r) { return r.answer.near[0].distance == 0; }) >= 475);
}

TEST_CASE("search: a service that ends answers or rejects everybody") {
    check_shutdown([] { return make_search(data(), with(8)); }, [](std::span<SearchRequest> requests) { ask_search(requests, 3); }, 3000);
}
