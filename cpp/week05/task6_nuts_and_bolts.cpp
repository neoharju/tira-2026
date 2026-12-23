// Task 6: find the bolt that fits each nut, with as few attempts as quicksort needs.
#include "tasks.hpp"

namespace w05 {

std::vector<int> match(Box& box) {
    // This is right, but it needs up to n * n attempts.
    int n = box.size();
    std::vector<int> result(n);
    for (int nut = 0; nut < n; nut++) {
        for (int bolt = 0; bolt < n; bolt++) {
            if (box.try_nut(nut, bolt) == 0) {
                result[nut] = bolt;
                break;
            }
        }
    }
    return result;
}

}  // namespace w05
