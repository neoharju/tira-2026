// Task 8: the full query. The simple version runs one operator after the other, and each of them writes its result to the memory.
#include "task_helpers.hpp"

namespace w47 {

void revenue(cuda::stream_ref stream, PackedSales sales, Products products, const Query& query, span<std::int64_t> sums) { baseline::revenue(stream, sales, products, query, sums); }

}  // namespace w47
