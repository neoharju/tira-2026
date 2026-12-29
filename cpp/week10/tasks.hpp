// Week 10: the functions that you write. Each task has its own file
// (task1_charging.cpp and so on). The tests are in test.cpp.
#pragma once
#include <string>
#include <vector>

namespace w10 {

// Task 1. The smallest amount of money that we have to pay to get from the position 0 to
// the position `end`, or -1 if it isn't possible. The car starts with a full battery, and
// with a full battery it can go at most `range` kilometres. The stations are sorted by
// their position, and there are at most 3000 of them.
struct Station {
    int position;  // from 1 to end - 1, and all positions are different
    int price;     // from 1 to 1000
};
[[nodiscard]] int cheapest_trip(const std::vector<Station>& stations, int range, int end);

// Task 2. The lines of the text, with the smallest possible sum of the penalties. There's
// one space between two words on the same line. There are between 1 and 5000 words, and no
// word is empty or longer than `width`. The width is at most 200.
[[nodiscard]] std::vector<std::string> break_lines(const std::vector<std::string>& words, int width);

// Task 3. The number of rows with the length n, as a remainder when it's divided by
// 1,000,000,007. The bricks have the lengths 1, 2 and 3 and c different colours, and two
// neighbours always have different colours. n and c are between 1 and 1,000,000.
[[nodiscard]] int count_walls(int n, int c);

// Task 4. The largest sum of points for an evening with `minutes` minutes. There's a break
// of 10 minutes between two films. There are at most 200 films and at most 20,000 minutes.
struct Film {
    int length;  // from 1 to 300 minutes
    int points;  // from 0 to 10
};
[[nodiscard]] int best_evening(const std::vector<Film>& films, int minutes);

// Task 5. The height of the highest tower. Both the width and the depth of a box have to be
// smaller than those of the box below it. There are at most 3000 boxes, and all numbers are
// between 1 and 1000. The list is a copy, so you can sort it.
struct Box {
    int width;
    int depth;
    int height;
};
[[nodiscard]] int highest_tower(std::vector<Box> boxes);

// Task 6. How much more money the first player gets than the second one, if both play as
// well as possible. There are at most 2000 coins with values from 1 to 1000.
[[nodiscard]] int best_lead(const std::vector<int>& coins);

// Task 7. The column of the best seam in each row, from the top to the bottom.
// importance[y][x] is the number in the row y and the column x, from 0 to 1000. All rows
// have the same length. There's at least one row and one column.
[[nodiscard]] std::vector<int> best_seam(const std::vector<std::vector<int>>& importance);

// Task 8. The time of the fastest round that begins and ends at the place 0 and goes to all
// other places exactly once. There are at least 2 and at most 16 places, and all times are
// between 1 and 1000.
[[nodiscard]] int fastest_round(const std::vector<std::vector<int>>& minutes);

}  // namespace w10
