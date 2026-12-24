// Task 4: the same data for all GPUs. In the simple version, one GPU sends all messages.
#include "task_helpers.hpp"

namespace w48 {

void broadcast(Gpus& gpus, const Parts& data, int root) { baseline::broadcast(gpus, data, root); }

}  // namespace w48
