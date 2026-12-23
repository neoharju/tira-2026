// Tests of the route planner. They know only the contract in routes.hpp.
#include <doctest/doctest.h>

#include <memory>
#include <vector>

#include "routes.hpp"
#include "test_tools.hpp"

using namespace w40;

namespace {

const w19::RoadMap& map() {
    static const w19::RoadMap m = optimized ? make_country(120, 100, 7) : make_country(40, 30, 7);
    return m;
}
RouteOptions with(int threads) {
    RouteOptions o;
    o.threads = threads;
    return o;
}

}  // namespace

TEST_CASE("routes: the check finds what is wrong") {
    // Two ways from 0 to 3: 0-1-3 has the length 5, and 0-2-3 has the length 4.
    const std::vector<w19::Edge> edges{{0, 1, 2}, {1, 3, 3}, {0, 2, 2}, {2, 3, 2}, {3, 0, 9}, {1, 0, 1}, {2, 0, 1}};
    w19::RoadMap small;
    small.graph = w19::build_csr(4, edges);
    small.reverse = w19::reverse(small.graph);
    small.points.resize(4);
    const auto verdict = [&](w19::Dist distance, std::vector<w19::Node> path) {
        std::vector<RouteRequest> r(1);
        r[0].question = {0, 3};
        r[0].answer = {distance, std::move(path)};
        r[0].reply();
        return check_routes(r, small, 1) == "";
    };
    CHECK(verdict(4, {0, 2, 3}));
    CHECK_FALSE(verdict(5, {0, 1, 3}));  // a path, but not the shortest one
    CHECK_FALSE(verdict(4, {0, 1, 3}));  // a wrong length
    CHECK_FALSE(verdict(4, {0, 3}));     // no such road
    CHECK_FALSE(verdict(4, {0, 2}));     // it ends too early
    CHECK_FALSE(verdict(4, {}));
}

TEST_CASE("routes: shortest paths, under stress") {
    for (int threads : {4, 8}) {
        CAPTURE(threads);
        const int before = threads_before();
        const std::unique_ptr<RouteService> service = make_routes(map(), with(threads));
        CHECK(at_most_threads(before + threads));
        std::vector<RouteRequest> requests(optimized ? 10'000 : 1'500);
        ask_routes(std::span(requests), map().graph.nodes(), 1);
        send_all(*service, std::span(requests), 10);  // always_accepted requests on their way
        CHECK(count(std::span<const RouteRequest>(requests), Status::rejected) == 0);
        CHECK(check_routes(requests, map(), optimized ? 2'000 : 300) == "");
    }
}

TEST_CASE("routes: the same questions again, the way back, short ways, and a path to itself") {
    const std::unique_ptr<RouteService> service = make_routes(map(), with(8));
    const w19::Graph& g = map().graph;
    std::vector<RouteRequest> requests(optimized ? 6'000 : 900);
    ask_routes(std::span(requests).first(requests.size() / 3), g.nodes(), 2);
    for (std::size_t i = requests.size() / 3; i < requests.size(); ++i) {
        const auto [source, target] = requests[i / 3].question;  // an older question
        if (i % 4 == 0) requests[i].question = {source, target};
        if (i % 4 == 1) requests[i].question = {target, source};
        if (i % 4 == 2) requests[i].question = {source, g.target[g.offset[source]]};  // to a neighbour
        if (i % 4 == 3) requests[i].question = {source, source};
    }
    send_all(*service, std::span(requests));
    CHECK(check_routes(requests, map(), requests.size()) == "");
    for (const RouteRequest& r : requests)
        if (r.question.source == r.question.target) CHECK(r.answer.path == std::vector{r.question.source});
}

TEST_CASE("routes: a service that ends answers or rejects everybody") {
    check_shutdown([] { return make_routes(map(), with(8)); }, [](std::span<RouteRequest> requests) { ask_routes(requests, map().graph.nodes(), 3); }, 3000);
}
