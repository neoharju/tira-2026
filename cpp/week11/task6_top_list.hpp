// Task 6: The top list
#pragma once
#include <vector>

namespace w11 {

class TopList {
public:
    // The list shows the k best results (k >= 1).
    explicit TopList(int k) {
        // Write your code here.
    }

    // Adds a result.
    void add(int score) {
        // Write your code here.
    }

    // The k best results so far, from the highest to the lowest, or all of them if there
    // are fewer than k.
    [[nodiscard]] std::vector<int> best() const {
        // Write your code here.
        return {};
    }

private:
    // Your variables come here.
};

}  // namespace w11
