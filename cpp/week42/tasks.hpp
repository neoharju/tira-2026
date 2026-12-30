// Week 42: the functions that you write. Each one is in its own file (task1_sectors.cpp, ...). The tests are in
// test.cpp and the speed goals in bench.cpp.
//
// All functions with a stream start kernels on it. All spans of these functions are in the memory of the GPU. A
// function without a result doesn't have to wait for its kernels: the caller does this. A function that returns a
// number has to wait, because the number is needed on the host.
#pragma once
#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>
#include <span>

namespace w42 {

using cuda::std::span;

// Task 1. How many sectors do the warps load? This function runs on the host. Thread i loads `bytes` bytes at
// addresses[i], or nothing at all if addresses[i] is no_load. The threads 0 to 31 are the first warp, and so on. The
// number of threads can be any number, so the last warp can have fewer than 32 threads. A sector is a piece of memory
// with 32 bytes, and its address is a multiple of 32. If several lanes of a warp need the same sector, the warp loads it
// only once. Each address is a multiple of `bytes`, which is 1, 2, 4, 8 or 16. The result is the sum over all warps.
inline constexpr std::uint64_t no_load = ~std::uint64_t{0};
[[nodiscard]] std::uint64_t count_sectors(std::span<const std::uint64_t> addresses, int bytes);

// Task 2. The transpose of a matrix: out[x * height + y] = in[y * width + x]. The width and the height can be any
// numbers from 1 on.
void transpose(cuda::stream_ref stream, span<const std::uint32_t> in, int width, int height, span<std::uint32_t> out);

// Task 3. The sum of all values. It fits into 64 bits. There can be no values at all: then it's 0.
[[nodiscard]] std::uint64_t sum(cuda::stream_ref stream, span<const std::uint32_t> values);

// Task 4. The largest sum of a sublist: of values[a] + values[a + 1] + ... + values[b] for all a <= b. There's at least
// one value.
[[nodiscard]] std::int64_t best_sum(cuda::stream_ref stream, span<const std::int32_t> values);

// Task 5. The exclusive scan: out[i] = in[0] + in[1] + ... + in[i - 1], and out[0] = 0. If a sum doesn't fit into 32
// bits, only its lowest 32 bits count, as always with std::uint32_t. in and out are different arrays.
void scan(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out);

// Task 6. The same as task 5, but each value is read from the memory of the GPU only once.
void scan_in_one_pass(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out);

// Task 7. Copies all values that are smaller than `limit` to the beginning of `out`, in the same order as in `in`, and
// returns their number. The other places of `out` can have any values at the end. out has the same size as in.
[[nodiscard]] std::size_t filter(cuda::stream_ref stream, span<const std::uint32_t> in, std::uint32_t limit, span<std::uint32_t> out);

// Task 8. The depth of each character in a text with brackets: the number of pairs ( ) or [ ] that it is in. A bracket
// itself belongs to its own pair. For example, the text "a(b[c]d)" has the depths 0 1 1 2 2 2 1 1. The result is true if
// the brackets match, and only then the depths have to be right. For this task, a ( can be closed by a ], so we only
// have to look at the number of open brackets: it's never negative, and 0 at the end. The text has at most 2^31 - 1
// characters.
[[nodiscard]] bool depths(cuda::stream_ref stream, span<const char> text, span<std::int32_t> depth);

// Simple versions for comparison (baseline.cu and baseline.cpp). The benchmarks compare your speed with them.
namespace baseline {
void transpose(cuda::stream_ref stream, span<const std::uint32_t> in, int width, int height, span<std::uint32_t> out);
[[nodiscard]] std::uint64_t sum(cuda::stream_ref stream, span<const std::uint32_t> values);
[[nodiscard]] std::int64_t best_sum(std::span<const std::int32_t> values);  // on the host, with all cores
void scan(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out);
void library_scan(cuda::stream_ref stream, span<const std::uint32_t> in, span<std::uint32_t> out);  // the scan of CUB
[[nodiscard]] std::size_t filter(cuda::stream_ref stream, span<const std::uint32_t> in, std::uint32_t limit, span<std::uint32_t> out);
[[nodiscard]] bool depths(std::span<const char> text, std::span<std::int32_t> depth);  // on the host, with one core
}  // namespace baseline

}  // namespace w42
