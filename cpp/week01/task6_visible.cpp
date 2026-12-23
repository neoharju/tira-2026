// Task 6: how many people in the queue see the stage?
#include "tasks.hpp"

namespace w01 {

int visible(const std::vector<int>& heights) {
    // This is right, but it takes O(n^2) time. Write a version that takes O(n) time.
    int n = heights.size();
    int result = 0;
    for (int i = 0; i < n; i++) {
        bool sees = true;
        for (int j = 0; j < i; j++) {
            if (heights[j] >= heights[i]) {
                sees = false;
            }
        }
        if (sees) {
            result += 1;
        }
    }
    return result;
}

}  // namespace w01
