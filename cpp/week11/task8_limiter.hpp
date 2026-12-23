// Task 8: Too many requests
#pragma once
#include <string>

namespace w11 {

class Limiter {
public:
    // Each user can have at most k requests within `seconds` seconds.
    Limiter(int k, int seconds) {
        // Write your code here.
    }

    // Is this request answered? The times never go down from one call to the next.
    bool allow(const std::string& user, int time) {
        // Write your code here.
        return false;
    }

private:
    // Your variables come here.
};

}  // namespace w11
