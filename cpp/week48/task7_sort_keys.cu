// Task 7: a sort on all GPUs. In the simple version, GPU 0 gets all keys and sorts them.
#include "task_helpers.hpp"

namespace w48 {

void sort_keys(Gpus& gpus, const Parts& keys) { baseline::sort_keys(gpus, keys); }

}  // namespace w48
