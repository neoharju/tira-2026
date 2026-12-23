// Task 1: the product of two matrices of floats. The simple version loads each number of a and b again and again.
#include "task_helpers.hpp"

namespace w45 {

void multiply(cuda::stream_ref stream, Shape shape, span<const float> a, span<const float> b, span<float> c) { baseline::multiply(stream, shape, a, b, c); }

}  // namespace w45
