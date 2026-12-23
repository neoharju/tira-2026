// Task 3: the new centroids of k-means. The simple version adds each number with an atomic operation.
#include "task_helpers.hpp"

namespace w46 {

void move_centroids(cuda::stream_ref stream, Vectors vectors, span<const std::uint32_t> nearest, span<Vector> centroids, span<std::uint32_t> sizes) {
    baseline::move_centroids(stream, vectors, nearest, centroids, sizes);
}

}  // namespace w46
