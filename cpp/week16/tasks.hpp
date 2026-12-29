// Week 16: the functions that you write. Each task has its own file (task1_meters.cpp and so
// on). The tests are in test.cpp. The class Network from the chapter is in flow.hpp.
#pragma once
#include <string>
#include <utility>
#include <vector>

namespace w16 {

// Task 1. The size of the flow that the meters show, or -1 if the numbers can't be right. The
// water flows from a to b. No pipe leads to the source, and no pipe begins at the sink. A meter
// can show any number, also a negative one.
struct MeteredPipe {
    int a;
    int b;
    int capacity;
    int meter;
};
[[nodiscard]] long long measured_flow(int n, const std::vector<MeteredPipe>& pipes, int source, int sink);

// Task 2. The largest number of people who can get home. Each path goes from a to b, and at most
// `people` people can use it. The list `stages` has pairs with a place and the number of people
// there, and `stations` has pairs with a place and the number of seats. All numbers of people and
// seats are between 0 and 1,000,000,000. A place can be in both lists, and also more than once.
struct Path {
    int a;
    int b;
    int people;
};
[[nodiscard]] long long people_home(int n, const std::vector<Path>& paths,
                      const std::vector<std::pair<int, int>>& stages,
                      const std::vector<std::pair<int, int>>& stations);

// Task 3. The positions of the cables that we cut, in any order. The virus can go through a cable
// in both directions. The prices are between 1 and 1,000,000. Both lists of computers have at
// least one element, and no computer is in both of them.
struct Cable {
    int a;
    int b;
    int price;
};
[[nodiscard]] std::vector<int> cables_to_cut(int n, const std::vector<Cable>& cables,
                               const std::vector<int>& infected, const std::vector<int>& servers);

// Task 4. The positions of the pipes for which the maximum flow would be larger if the capacity of
// this one pipe was larger by 1, in increasing order. The capacities are between 1 and
// 1,000,000,000.
struct Pipe {
    int a;
    int b;
    int capacity;
};
[[nodiscard]] std::vector<int> useful_pipes(int n, const std::vector<Pipe>& pipes, int source, int sink);

// Task 5. For each person, the person who gets the present, or an empty list if there's no
// solution. The list ideas[i] has the people for whom the person i has an idea.
[[nodiscard]] std::vector<int> presents(const std::vector<std::vector<int>>& ideas);

// Task 6. The largest number of lasers. All rows of the map have the same length.
[[nodiscard]] int most_lasers(const std::vector<std::string>& map);

// Task 7. The largest number of messengers from one town to another. The roads can be used in both
// directions, but only by one messenger.
[[nodiscard]] int most_messengers(int n, const std::vector<std::pair<int, int>>& roads, int from, int to);

// Task 8. The largest sum of the values that the company can dig out, or 0 if it's better not to
// dig. The value ground[z][y][x] belongs to the depth z, the row y and the column x.
[[nodiscard]] int best_mine(const std::vector<std::vector<std::vector<int>>>& ground);

}  // namespace w16
