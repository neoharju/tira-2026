// Task 2: the product with the matrix units and WMMA. The simple version loads all pieces from the memory of the GPU.
#include <mma.h>

#include "task_helpers.hpp"

namespace w45 {

void multiply_wmma(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) { baseline::multiply_wmma(stream, shape, a, b, c); }

}  // namespace w45
