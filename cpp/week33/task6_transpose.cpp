// Task 6: the transpose of a large matrix in blocks that fit in the cache, with
// your transpose8 of task 5 inside the blocks. Now this is the loop of the
// baseline: each write goes to a different cache line and a different page.
// Automatic vectorization is off for this file.
#include "tasks.hpp"

namespace w33 {

void transpose(std::span<const float> in, std::span<float> out, std::size_t rows, std::size_t cols) {
    for (std::size_t r = 0; r < rows; ++r)
        for (std::size_t c = 0; c < cols; ++c) out[c * rows + r] = in[r * cols + c];
}

}  // namespace w33
