// Week 2: the functions that you write. Each task has its own file
// (task1_typed.cpp and so on). The tests are in test.cpp.
#pragma once
#include <string>
#include <string_view>
#include <vector>

namespace w02 {

// Task 1. The text after all keys, where '<' is the backspace key.
[[nodiscard]] std::string typed(const std::string& keys);

// Task 2. Keeps the first value, and then only the values that differ by at least
// d from the last value that it kept. It changes the list itself, with O(1) memory.
void thin_out(std::vector<int>& values, int d);

// Task 3. Puts values[j] in front of the element that is at index positions[j] in
// numbers. The positions are in increasing order, from 0 to numbers.size().
[[nodiscard]] std::vector<int> insert_all(const std::vector<int>& numbers, const std::vector<int>& positions,
                                          const std::vector<int>& values);

// Task 4. How many elements move to a new place in total.
[[nodiscard]] long long moves(const std::string& operations);

// Task 5. Reverses the order of the words in the text, with O(1) memory.
void reverse_words(std::string& text);

// Task 6. The first one of the longest words. The result is a part of the text.
[[nodiscard]] std::string_view longest_word(std::string_view text);

// Task 7. Three functions, each with one mistake.
// The largest difference between two numbers that are next to each other, or 0
// if there are fewer than two numbers.
[[nodiscard]] int largest_step(const std::vector<int>& numbers);
// Adds k copies of the first element to the end of the list.
void repeat_first(std::vector<int>& numbers, int k);
// The first word of a line, up to the first space.
[[nodiscard]] std::string_view first_word(const std::string& line);

// Task 8. The people 1, ..., n are in a queue, with person 1 at the front. In each
// move, `person` goes directly behind the person `behind`, or to the front of the
// queue if `behind` is 0. Returns the queue at the end. The two numbers of a move
// are never the same.
struct Move {
    int person;
    int behind;
};
[[nodiscard]] std::vector<int> final_queue(int n, const std::vector<Move>& moves);

}  // namespace w02
