// Task 5: the sums over all GPUs. In the simple version, GPU 0 gets everything, adds it up, and sends the sums back.
#include "task_helpers.hpp"

namespace w48 {

void all_reduce(Gpus& gpus, const Parts& data) { baseline::all_reduce(gpus, data); }

}  // namespace w48
