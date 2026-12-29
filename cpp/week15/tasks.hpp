// Week 15: the functions that you write. Each task has its own file (task1_choirs.cpp
// and so on). The tests are in test.cpp.
#pragma once
#include <string>
#include <utility>
#include <vector>

namespace w15 {

// Task 1. The list `songs` has the songs of each singer, which are numbers between 0 and
// 1,000,000,000, and each step has two different singers. The result has the number of different
// songs that the choir of these two singers can sing after each step.
[[nodiscard]] std::vector<int> count_songs(const std::vector<std::vector<int>>& songs,
                             const std::vector<std::pair<int, int>>& steps);

// Task 2. The bridge bridges[i] connects two different islands, and it was built in the year i.
// The result has the first year in which we can walk between the two islands of each question,
// or -1 if we can't do it at the end. The two islands of a question are different.
[[nodiscard]] std::vector<int> first_years(int n, const std::vector<std::pair<int, int>>& bridges,
                             const std::vector<std::pair<int, int>>& questions);

// Task 3. The size of the largest connected part of the puzzle after each piece. Each piece has
// its row (from 0 to height - 1) and its column (from 0 to width - 1).
struct Piece {
    int y;
    int x;
};
[[nodiscard]] std::vector<int> largest_parts(int height, int width, const std::vector<Piece>& pieces);

// Task 4. The number of buildings with electricity after each broken cable. The list `stations`
// has the buildings that are power stations, and it has at least one element. The list `broken`
// has positions in the list `cables`, and each position is in it at most once.
[[nodiscard]] std::vector<int> with_electricity(int n, const std::vector<std::pair<int, int>>& cables,
                                  const std::vector<int>& stations, const std::vector<int>& broken);

// Task 5. The number of notes that we throw away, because they contradict the notes that we've
// believed before. If `later` is 0, a and b work in the same shift. If it's 1, b works in the
// shift that follows the shift of a. The persons a and b are different.
struct Note {
    int a;
    int b;
    int later;
};
[[nodiscard]] int count_wrong(int n, const std::vector<Note>& notes);

// Task 6. The square of the largest possible gap, if we divide the stars into k constellations.
// The coordinates are between -10,000 and 10,000, and no two stars are at the same place.
struct Star {
    int x;
    int y;
};
[[nodiscard]] int largest_gap(const std::vector<Star>& stars, int k);

// Task 7. For each road, the lowest price of a network that connects all villages and has this
// road. The prices are between 1 and 1,000,000,000, and the two villages of a road are different.
// If we build all roads, we can go from each village to every other one.
struct Road {
    int a;
    int b;
    int price;
};
[[nodiscard]] std::vector<long long> with_each_road(int n, const std::vector<Road>& roads);

// Task 8. The smallest possible number of mistakes in all copies together. All texts have the
// same length, and there's at least one text. Your function may use at most 1 megabyte of memory.
[[nodiscard]] int fewest_mistakes(const std::vector<std::string>& copies);

}  // namespace w15
