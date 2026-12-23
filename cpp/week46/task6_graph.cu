// Task 6: the search in a graph. The simple version has one block for each query, and one of its threads takes care of the list.
#include "task_helpers.hpp"

namespace w46 {

void search_graph(cuda::stream_ref stream, Vectors queries, Vectors vectors, span<const std::uint32_t> graph, span<const std::uint32_t> starts, int size, int k,
                  span<Result> best) {
    baseline::search_graph(stream, queries, vectors, graph, starts, size, k, best);
}

}  // namespace w46
