// Task 8: an index of your choice. This one has no index at all: it looks at all vectors, with your search of task 2.
#include "task_helpers.hpp"

namespace w46 {

namespace {

struct AllVectors : Index {
    Vectors vectors;
    explicit AllVectors(Vectors all) : vectors(all) {}
    void search(cuda::stream_ref stream, Vectors queries, span<Result> best) override { w46::search(stream, queries, vectors, 10, best); }
};

}  // namespace

std::unique_ptr<Index> make_index(cuda::stream_ref, Vectors vectors) { return std::make_unique<AllVectors>(vectors); }

}  // namespace w46
