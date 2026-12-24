// Task 3: a plate on several GPUs. In the simple version, the rows at the borders go over the host, and everything waits for them.
#include "task_helpers.hpp"

namespace w48 {

void heat(Gpus& gpus, Plate& plate, int steps) { baseline::heat(gpus, plate, steps); }

}  // namespace w48
