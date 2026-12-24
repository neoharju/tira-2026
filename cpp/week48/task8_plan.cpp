// Task 8: a plan for a broadcast. In the simple version, GPU 0 sends everything to one GPU after the other.
#include "tasks.hpp"

namespace w48 {

std::vector<Message> plan_broadcast(int gpus, std::size_t bytes, Link link) { return baseline::plan_broadcast(gpus, bytes, link); }

}  // namespace w48
