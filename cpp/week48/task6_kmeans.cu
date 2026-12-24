// Task 6: k-means for an image on several GPUs. In the simple version, the host adds the sums of the GPUs.
#include "task_helpers.hpp"

namespace w48 {

void kmeans(Gpus& gpus, const Communicators& communicators, const Parts& pixels, const Parts& colours, int rounds) { baseline::kmeans(gpus, communicators, pixels, colours, rounds); }

}  // namespace w48
