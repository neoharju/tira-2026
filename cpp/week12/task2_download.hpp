// Task 2: The download
#pragma once

namespace w12 {

class Download {
public:
    // The bytes from `begin` to `end - 1` have arrived, where 0 <= begin < end.
    void add(long long begin, long long end) {
        // Write your code here.
    }

    // How many different bytes have arrived so far.
    [[nodiscard]] long long received() const {
        // Write your code here.
        return 0;
    }

    // The first byte that hasn't arrived yet, beginning at `position`.
    [[nodiscard]] long long first_missing(long long position) const {
        // Write your code here.
        return -1;
    }

private:
    // Your variables come here.
};

}  // namespace w12
