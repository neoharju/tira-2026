// Week 9: the functions that you write. Each task has its own file
// (task1_formulas.cpp and so on). The tests are in test.cpp.
#pragma once
#include <string>
#include <utility>
#include <vector>

namespace w09 {

// Task 1. The number of formulas with the value `target`. Between any two digits, there's
// a '+', a '-' or nothing at all. There are between 1 and 12 digits.
[[nodiscard]] int count_formulas(const std::string& digits, long long target);

// Task 2. The smallest number of people who have all of the skills 0, 1, ..., k - 1
// together, or -1 if it isn't possible. people[i] is a list of the skills of the person i.
// There are between 1 and 20 people, and between 1 and 30 skills.
[[nodiscard]] int smallest_team(int k, const std::vector<std::vector<int>>& people);

// Task 3. The largest number of wishes that can come true at the same time, if the people
// 0, 1, ..., n - 1 stand in a row. Each wish is a pair of two different people who'd like
// to stand next to each other. No pair appears twice, and n is between 1 and 9.
[[nodiscard]] int best_photo(int n, const std::vector<std::pair<int, int>>& wishes);

// Task 4. The number of words with n letters a, b and c that aren't boring. A word is boring
// if some part of it is followed immediately by the same part. n is between 1 and 35.
[[nodiscard]] int count_words(int n);

// Task 5. The smallest number of days for the exams 0, 1, ..., n - 1. Two exams with a
// conflict have to be on different days. n is between 1 and 14.
[[nodiscard]] int fewest_days(int n, const std::vector<std::pair<int, int>>& conflicts);

// Task 6. The smallest number of photos such that every guest is on at least one of them.
// A guest is on a photo if arrives <= time of the photo <= leaves. The list is a copy, so
// you can sort it.
struct Guest {
    int arrives;  // from 0 to 1,000,000,000
    int leaves;   // not smaller than `arrives`
};
[[nodiscard]] int fewest_photos(std::vector<Guest> guests);

// Task 7. The smallest possible sum of all costs. The document i needs minutes[i] minutes,
// and it costs cost[i] euros for each minute from the beginning until it's ready. All
// numbers are between 1 and 1000.
[[nodiscard]] long long least_cost(const std::vector<int>& minutes, const std::vector<int>& cost);

// Task 8. The smallest sum for which the greedy algorithm uses more coins than necessary,
// or 0 if this never happens. The values are sorted, and all of them are different. The
// first one is 1, and the last one is at most 100,000. There are at most 20 of them.
[[nodiscard]] int first_mistake(const std::vector<int>& coins);

}  // namespace w09
