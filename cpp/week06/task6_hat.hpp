// Task 6: Names in a hat
#pragma once
#include <string>
#include <unordered_map>
#include <vector>

namespace w06 {

class Hat {
public:
    // Puts a name into the hat, unless it is already there.
    void put(const std::string& name) {
        // Write your code here.
    }

    // Removes a name, if it is there.
    void take_out(const std::string& name) {
        // Write your code here.
    }

    // The number of names in the hat.
    [[nodiscard]] int size() const {
        // Write your code here.
        return 0;
    }

    // The name at the index i, from 0 to size() - 1.
    [[nodiscard]] std::string name(int i) const {
        // Write your code here.
        return "";
    }

private:
    // Your variables come here.
};

}  // namespace w06
