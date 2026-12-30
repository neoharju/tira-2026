// Week 5: the functions that you write. Each task has its own file
// (task1_fair_presents.cpp and so on). The tests are in test.cpp.
#pragma once
#include "box.hpp"

#include <string>
#include <vector>

namespace w05 {

// Some of the lists are copies (without `const` and `&`), so you can sort them.

// Task 1. The smallest possible difference between the most expensive and the cheapest
// of k presents. There are at least k prices, and k >= 1.
[[nodiscard]] int fairest_choice(std::vector<int> prices, int k);

// Task 2. The names of the countries in the order of the medal table.
struct Country {
    std::string name;
    int gold;
    int silver;
    int bronze;
};
[[nodiscard]] std::vector<std::string> medal_table(std::vector<Country> countries);

// Task 3. The largest number of people who can get skis. The length of the skis can
// differ from the wish by at most d.
[[nodiscard]] int rent_skis(std::vector<int> wishes, std::vector<int> skis, int d);

// Task 4. The total length of the road that is lit. A lamp lights the road from
// position - reach to position + reach.
struct Lamp {
    int position;  // from -1,000,000,000 to 1,000,000,000
    int reach;     // from 0 to 1,000,000,000
};
[[nodiscard]] long long lit_length(std::vector<Lamp> lamps);

// Task 5. The number of pairs of films that are in a different order in the two lists.
// Both lists have the numbers 0, 1, ..., n - 1.
[[nodiscard]] long long count_disagreements(const std::vector<int>& a, const std::vector<int>& b);

// Task 6. For each nut, the number of the bolt that fits. See box.hpp.
[[nodiscard]] std::vector<int> match(Box& box);

// Task 7. For each question, the number of requests from the time `from` to the time `to`.
struct Question {
    int from;
    int to;
};
[[nodiscard]] std::vector<int> count_requests(std::vector<int> times, const std::vector<Question>& questions);

// Task 8. The smallest number p such that you can read the book in `days` days (days >= 1)
// and never have to read more than p pages on the same day.
[[nodiscard]] long long pages_per_day(const std::vector<int>& chapters, int days);

}  // namespace w05
