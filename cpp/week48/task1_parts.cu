// Task 1: an array in parts. In the simple version, the host waits for each part before it sends the next one.
#include "task_helpers.hpp"

namespace w48 {

void process(cuda::device_ref device, span<float> data, std::size_t part, Work work) { baseline::process(device, data, part, work); }

}  // namespace w48
