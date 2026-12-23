// Week 40: the route planner of weeks 18 to 20 as a service. This file says what
// the service must do, and workload.cpp checks it. Both are given, and the
// grader uses its own copies. How the service does it is in systems/routes.
#pragma once
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string>
#include <vector>

#include "../week19/graph.hpp"
#include "service.hpp"

namespace w40 {

struct RouteQuestion {
    w19::Node source = 0, target = 0;
};

struct RouteAnswer {
    w19::Dist distance = w19::INF;
    std::vector<w19::Node> path;  // source, ..., target, with every crossing on the way
};

// The contract:
//  * `path` is a path in map.graph from the source to the target, its length is
//    `distance`, and no other path is shorter. A path from a node to itself has
//    one node and the length 0. The map connects all nodes with each other, and
//    its weights are times: the way with the fewest metres is often not the best.
//  * Two questions have the same source and target only by chance.
//  * The service can prepare the map before the first request, with as many
//    threads as it wants, but they end before the first request.
//  * The service starts at most options.threads threads.
using RouteService = Service<RouteQuestion, RouteAnswer>;
using RouteRequest = RouteService::Request;

struct RouteOptions : Options {};

// A country with width x height crossings, 100 m apart, and three kinds of roads:
// streets (30 km/h), a main road in every 8th row and column (60 km/h), and a
// motorway in every 64th one (120 km/h). In each column, only 4 of 10 pieces of a
// street exist. A weight is a time in tenths of a second. A piece can take 20 %
// longer or shorter than its speed says.
w19::RoadMap make_country(w19::Node width, w19::Node height, std::uint64_t seed);

// Defined in systems/routes: a service that is ready for questions about this
// map. The map stays where it is until the service has ended.
std::unique_ptr<RouteService> make_routes(const w19::RoadMap& map, const RouteOptions& options);

// New questions: two random crossings of the map for each request.
void ask_routes(std::span<RouteRequest> requests, w19::Node nodes, std::uint64_t seed);

// An empty string if all answers are right, or what is wrong with the first bad
// one. It walks along every path. That there is no shorter one, it checks for at
// most `sample` of them, because this needs a search in the whole map.
std::string check_routes(std::span<const RouteRequest> requests, const w19::RoadMap& map, std::size_t sample);

}  // namespace w40
