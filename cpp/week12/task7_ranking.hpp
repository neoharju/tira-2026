// Task 7: The ranking
#pragma once
#include <string>

namespace w12 {

class Ranking {
public:
    // This player now has this score. The first time, this also adds the player. The scores
    // are between -1,000,000,000 and 1,000,000,000.
    void set_score(const std::string& name, int score) {
        // Write your code here.
    }

    // The place of a player who has a score. The best place is 1.
    [[nodiscard]] int place(const std::string& name) const {
        // Write your code here.
        return 0;
    }

    // The name of the player at this place, from 1 to the number of players.
    [[nodiscard]] std::string player(int place) const {
        // Write your code here.
        return "";
    }

private:
    // Your variables come here.
};

}  // namespace w12
