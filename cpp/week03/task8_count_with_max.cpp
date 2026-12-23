// Task 8: how many sublists have x as their largest element? O(n) time.
#include "tasks.hpp"

#include <algorithm>

namespace w03 {

long long count_with_max(const std::vector<int>& numbers, int x) {
    // This is right, but it takes O(n^2) time. You can use it to test your own version.
    int n = numbers.size();
    long long result = 0;
    for (int first = 0; first < n; first++) {
        int largest = numbers[first];
        for (int last = first; last < n; last++) {
            largest = std::max(largest, numbers[last]);
            if (largest == x) {
                result += 1;
            }
        }
    }
    return result;
}

}  // namespace w03
