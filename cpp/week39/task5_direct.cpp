// Task 5: any range of a file with direct I/O. Now this reads one page of 4096
// bytes after the other, through a small buffer: it is correct, and slow.
#include "tasks.hpp"

namespace w39 {

std::size_t read_direct(File& file, std::uint64_t offset, std::span<std::byte> out) { return baseline::read_direct(file, offset, out); }

}  // namespace w39
