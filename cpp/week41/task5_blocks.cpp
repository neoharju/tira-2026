// Task 5: how many blocks fit into one multiprocessor? This function runs on the host.
#include "tasks.hpp"

namespace w41 {

int blocks_in_sm(const Kernel& kernel, const Sm& sm) {
    // TODO: four limits, and the smallest one counts.
    (void)kernel, (void)sm;
    return 0;
}

}  // namespace w41
