// Task 8: the fastest product. You can begin with your solution of task 4.
#include "task_helpers.hpp"

namespace w45 {

void multiply_fast(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) { baseline::multiply_one_buffer(stream, shape, a, b, c); }

}  // namespace w45
