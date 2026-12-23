// Task 2: the k best results for each query. The simple version has one block for each query.
#include "task_helpers.hpp"

namespace w46 {

void search(cuda::stream_ref stream, Vectors queries, Vectors vectors, int k, span<Result> best) { baseline::search(stream, queries, vectors, k, best); }

}  // namespace w46
