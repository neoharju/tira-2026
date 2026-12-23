// Task 1: the nearest vector for each query. The simple version has one block for each query.
#include "task_helpers.hpp"

namespace w46 {

void nearest(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<Result> best) { baseline::nearest(stream, queries, vectors, best); }

}  // namespace w46
