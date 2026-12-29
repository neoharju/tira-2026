// Task 5: The votes
#pragma once
#include <string>
#include <unordered_map>
#include <vector>

namespace w06 {

class Votes {
public:
    // Adds one vote for the name.
    void vote(const std::string& name) {
        // Write your code here.
    }

    // Removes one vote for the name. It has at least one.
    void take_back(const std::string& name) {
        // Write your code here.
    }

    // The number of votes of the name with the most votes. It is 0 if there are no votes.
    [[nodiscard]] int most_votes() const {
        // Write your code here.
        return 0;
    }

private:
    // Your variables come here.
};

}  // namespace w06
