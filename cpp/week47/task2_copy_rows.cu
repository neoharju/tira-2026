// Task 2: the selected rows of some columns. The simple version has a flag and a place in the memory for each row.
#include "task_helpers.hpp"

namespace w47 {

std::uint32_t copy_rows(cuda::stream_ref stream, std::span<const Column> columns, span<const std::uint32_t> selected, std::span<const NewColumn> results) {
    return baseline::copy_rows(stream, columns, selected, results);
}

}  // namespace w47
