// Task 4: the search in some of the lists. The simple version has one block for each query.
#include "task_helpers.hpp"

namespace w46 {

void search_lists(cuda::stream_ref stream, Vectors queries, Lists lists, span<const std::uint32_t> probes, int k, span<Result> best) {
    baseline::search_lists(stream, queries, lists, probes, k, best);
}

}  // namespace w46
