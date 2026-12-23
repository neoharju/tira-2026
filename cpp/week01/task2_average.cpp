// Task 2: the average of the numbers, rounded down.
#include "tasks.hpp"

namespace w01 {

int average(const std::vector<int>& numbers) {
    // This is right for small numbers. Find out what goes wrong with large and with negative ones.
    int sum = 0;
    for (int x : numbers) {
        sum += x;
    }
    int n = numbers.size();
    return sum / n;
}

}  // namespace w01
