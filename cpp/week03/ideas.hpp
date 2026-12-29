// Three problems for task 3. Each of them has a slow function that is right, and a
// fast function that is somebody's idea, and wrong. Do not change this file.
#pragma once
#include <algorithm>
#include <functional>
#include <vector>

namespace w03 {

// Problem 1: the largest profit from buying a share on one day and selling it on a
// later day, or 0. The list has at least one number.
[[nodiscard]] inline int slow_1(const std::vector<int>& prices) {
    int n = prices.size();
    int best = 0;
    for (int i = 0; i < n; i++) {
        for (int j = i + 1; j < n; j++) {
            best = std::max(best, prices[j] - prices[i]);
        }
    }
    return best;
}

// The idea: sell on the day with the highest price, and buy on the cheapest day before it.
[[nodiscard]] inline int fast_1(const std::vector<int>& prices) {
    auto sell_day = std::ranges::max_element(prices);
    return *sell_day - *std::min_element(prices.begin(), sell_day + 1);
}

// Problem 2: the largest product of two numbers that are at different indexes. The
// list has at least two numbers.
[[nodiscard]] inline int slow_2(const std::vector<int>& numbers) {
    int n = numbers.size();
    int best = numbers[0] * numbers[1];
    for (int i = 0; i < n; i++) {
        for (int j = i + 1; j < n; j++) {
            best = std::max(best, numbers[i] * numbers[j]);
        }
    }
    return best;
}

// The idea: take the two largest numbers.
[[nodiscard]] inline int fast_2(const std::vector<int>& numbers) {
    int first = std::max(numbers[0], numbers[1]);
    int second = std::min(numbers[0], numbers[1]);
    int n = numbers.size();
    for (int i = 2; i < n; i++) {
        if (numbers[i] > first) {
            second = first;
            first = numbers[i];
        } else if (numbers[i] > second) {
            second = numbers[i];
        }
    }
    return first * second;
}

// Problem 3: can we divide the numbers into two groups with the same sum? The list
// has at least one number.
[[nodiscard]] inline bool slow_3(const std::vector<int>& numbers) {
    int n = numbers.size();
    // Each choice of the first group is a number from 0 to 2^n - 1. (Chapter 9 explains this.)
    for (int choice = 0; choice < (1 << n); choice++) {
        int left = 0, right = 0;
        for (int i = 0; i < n; i++) {
            if (choice >> i & 1) {
                left += numbers[i];
            } else {
                right += numbers[i];
            }
        }
        if (left == right) {
            return true;
        }
    }
    return false;
}

// The idea: go from the largest number to the smallest one, and always put the
// number into the group that has the smaller sum.
[[nodiscard]] inline bool fast_3(std::vector<int> numbers) {
    std::ranges::sort(numbers, std::greater());
    int left = 0, right = 0;
    for (int x : numbers) {
        if (left <= right) {
            left += x;
        } else {
            right += x;
        }
    }
    return left == right;
}

}  // namespace w03
