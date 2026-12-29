// Week 11: the functions and classes that you write. Each task has its own file
// (task1_snake.cpp and so on). The classes of the tasks 5, 6 and 8 are in header
// files. You can add variables and methods of your own to them, but the tests only
// use the methods that are already there.
#pragma once
#include "task5_emergency_room.hpp"
#include "task6_top_list.hpp"
#include "task8_limiter.hpp"

#include <string>
#include <vector>

namespace w11 {

// Task 1. The length of the snake at the end of the game, or after all moves. The snake
// begins at the square (0, 0) with the length 1. The first apple is there from the
// beginning, and the next one appears when the one before it has been eaten. An apple
// never appears on a square where the snake is. After the last apple there are no more.
// The board has at least one square and at most 1,000,000 squares.
struct Square {
    int y;  // the row, from 0 to height - 1
    int x;  // the column, from 0 to width - 1
};
[[nodiscard]] int play_snake(int height, int width, const std::vector<Square>& apples, const std::string& moves);

// Task 2. The area of the largest poster. The heights are between 1 and 1,000,000,000.
[[nodiscard]] long long largest_poster(const std::vector<int>& heights);

// Task 3. How many minutes all customers wait together. The customers are sorted by the
// time when they come, and there's at least one checkout.
struct Customer {
    int comes;    // from 0 to 1,000,000
    int minutes;  // from 1 to 1000
};
[[nodiscard]] long long total_waiting(const std::vector<Customer>& customers, int checkouts);

// Task 4. The lowest price to cut a board into pieces with these lengths. At the
// beginning, the board is as long as all pieces together. There's at least one piece,
// and the lengths are between 1 and 1,000,000.
[[nodiscard]] long long cheapest_cuts(const std::vector<int>& lengths);

// Task 7. The length of the longest sublist in which the largest and the smallest number
// differ by at most d. The temperatures are between -1000 and 1000, and d >= 0.
[[nodiscard]] int longest_calm(const std::vector<int>& temperatures, int d);

}  // namespace w11
