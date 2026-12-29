// Week 14: the functions that you write. Each task has its own file (task1_flight.cpp
// and so on). The tests are in test.cpp.
#pragma once
#include "graph.hpp"

#include <string>
#include <vector>

namespace w14 {

// In all graphs, the nodes are 0, 1, ..., n - 1, and no edge goes from a node to itself.
// There can be several edges between the same two nodes.

// Task 1. The lowest price for a trip with at most `most` flights, or -1 if there's no such
// trip. The cities `from` and `to` are different. Prices are between 0 and 1,000,000,000.
[[nodiscard]] long long cheapest_trip(int n, const std::vector<Edge>& flights, int from, int to, int most);

// Task 2. The earliest time for each step, or an empty list if the rules contradict each other.
// The step b begins at least `least` and at most `most` minutes after the step a. The numbers
// `least` and `most` are between 0 and 100,000, and `least` isn't larger than `most`. No step
// begins before the time 0.
struct Rule {
    int a;
    int b;
    int least;
    int most;
};
[[nodiscard]] std::vector<long long> plan(int n, const std::vector<Rule>& rules);

// Task 3. The earliest time at which we can be on each island, or -1 if we can't get there. The
// ferries of a line leave at the times first, first + period, first + 2 * period and so on.
// `first` is between 0 and 1,000,000,000, and `period` and `duration` are between 1 and
// 1,000,000,000.
struct Line {
    int from;
    int to;
    int first;
    int period;
    int duration;
};
[[nodiscard]] std::vector<long long> arrivals(int n, const std::vector<Line>& lines, int start);

// Task 4. The largest height of a mast with which a boat can go from `from` to `to`, or 0 if
// there's no way. We can use each canal in both directions, and its weight is the height of its
// lowest bridge, between 1 and 1,000,000,000.
[[nodiscard]] int highest_mast(int n, const std::vector<Edge>& canals, int from, int to);

// Task 5. The positions of all streets in the list `streets` that are part of a shortest way,
// from the smallest to the largest. The weights are between 1 and 1,000,000,000. The crossings
// `from` and `to` are different.
[[nodiscard]] std::vector<int> possible_streets(int n, const std::vector<Edge>& streets, int from, int to);

// Task 6. The smallest number of minutes for the trip, or -1 if it isn't possible. We can use
// each road in both directions, and its weight is its length in kilometres, between 1 and
// 1,000. At the place i, the scooter needs charge[i] minutes for one percent, between 1 and
// 1,000. At the beginning, the battery is full.
[[nodiscard]] int fastest_trip(int n, const std::vector<Edge>& roads, const std::vector<int>& charge, int from, int to);

// Task 7. The smallest number of turns on the way from one free square to another, or -1 if
// there's no way. There's no wall around the map, but the robot can't leave it.
struct Square {
    int y;
    int x;
};
[[nodiscard]] int fewest_turns(const std::vector<std::string>& map, Square start, Square end);

// Task 8. The answers to all questions: how many minutes do we need from one station to another
// on this day? If one of the two isn't open yet, or if there's no way, the answer is -1. On the
// day opens[i], the station i is already open. We can use each track in both directions, and its
// weight is between 1 and 1,000,000. The days are between 0 and 1,000,000,000.
struct Question {
    int from;
    int to;
    int day;
};
[[nodiscard]] std::vector<int> travel_times(const std::vector<int>& opens, const std::vector<Edge>& tracks,
                              const std::vector<Question>& questions);

}  // namespace w14
