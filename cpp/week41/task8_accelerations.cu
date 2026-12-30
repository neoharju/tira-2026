// Task 8: bodies that attract each other. This version is correct, but it's much slower than it has to be. Look at
// the types of the numbers first.
#include <cuda/launch>

#include "gpu.hpp"
#include "tasks.hpp"

namespace w41 {

namespace {

__global__ void accelerations_kernel(span<const Body> bodies, float softening, span<Acceleration> out) {
    const auto i = cuda::gpu_thread.rank(cuda::grid);
    if (i >= bodies.size()) return;
    Acceleration a{0, 0, 0, 0};
    for (std::size_t j = 0; j < bodies.size(); ++j) {
        const float dx = bodies[j].x - bodies[i].x;
        const float dy = bodies[j].y - bodies[i].y;
        const float dz = bodies[j].z - bodies[i].z;
        const float distance = sqrt(dx * dx + dy * dy + dz * dz + softening);
        const float weight = bodies[j].mass * (1.0 / pow(distance, 3.0));
        a.x += weight * dx;
        a.y += weight * dy;
        a.z += weight * dz;
    }
    out[i] = a;
}

}  // namespace

void accelerations(cuda::stream_ref stream, span<const Body> bodies, float softening, span<Acceleration> out) {
    if (bodies.empty()) return;
    cuda::launch(stream, tira::distribute<256>(bodies.size()), accelerations_kernel, bodies, softening, out);
}

}  // namespace w41
