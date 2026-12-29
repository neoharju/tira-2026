// Task 3: insert many values into a list at once, in O(n + m) time.
#include "tasks.hpp"

namespace w02 {

std::vector<int> insert_all(const std::vector<int>& numbers, const std::vector<int>& positions,
                            const std::vector<int>& values) {
    // This is right, but it takes O(m(n + m)) time. (It begins with the last position, because
    // then the positions before it stay the same.) Write a version that takes O(n + m) time.
    std::vector<int> result = numbers;
    for (int j = static_cast<int>(positions.size()) - 1; j >= 0; j--) {
        result.insert(result.begin() + positions[j], values[j]);
    }
    return result;
}

}  // namespace w02
