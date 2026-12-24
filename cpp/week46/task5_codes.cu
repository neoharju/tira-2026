// Task 5: the search in product codes. The simple version has a table for each query.
#include "task_helpers.hpp"

namespace w46 {

void search_codes(cuda::stream_ref stream, Vectors queries, Codes codes, int k, span<Result> best) { baseline::search_codes(stream, queries, codes, k, best); }

}  // namespace w46
