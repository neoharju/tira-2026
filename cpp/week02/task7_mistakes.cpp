// Task 7: each of these functions has one mistake with memory. Find it and repair it.
#include "tasks.hpp"

#include <algorithm>
#include <cstdlib>

namespace w02 {

int largest_step(const std::vector<int>& numbers) {
    int n = numbers.size();
    int result = 0;
    for (int i = 0; i < n; i++) {
        result = std::max(result, std::abs(numbers[i + 1] - numbers[i]));
    }
    return result;
}

void repeat_first(std::vector<int>& numbers, int k) {
    const int& first = numbers[0];
    for (int i = 0; i < k; i++) {
        numbers.push_back(first);
    }
}

std::string_view first_word(const std::string& line) {
    std::string word;
    for (char c : line) {
        if (c == ' ') {
            break;
        }
        word.push_back(c);
    }
    return word;
}

}  // namespace w02
