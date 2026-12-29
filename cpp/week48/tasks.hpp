// Week 48: the functions that you write. Each one is in its own file (task1_parts.cu, ...). The tests are in test.cpp and the speed goals
// in bench.cpp.
//
// The tasks 3 to 7 work with a list of GPUs (gpus.hpp). An array is divided into parts, and part g is in the memory of GPU g of the list. The
// caller doesn't wait before it calls your function, and your function doesn't have to wait at its end either:
//  - When it starts, there can still be work in gpus[g].stream that writes the data of GPU g, or that still reads the old values there.
//  - After the call, the caller puts more work into gpus[g].stream, which uses the results or writes something else into the arrays.
// So a copy from one GPU to another has to wait for the streams of both GPUs, and later, both streams have to wait for the copy. The caller
// doesn't use the streams gpus[g].link.
//
// You can make buffers for other data that you need. A sort, a merge and some other kernels are ready in kernels.hpp.
#pragma once
#include <cstddef>
#include <cstdint>
#include <cuda/buffer>
#include <cuda/devices>
#include <cuda/std/span>
#include <cuda/stream>
#include <vector>

#include "communicators.hpp"
#include "gpus.hpp"
#include "kernels.hpp"

namespace w48 {

// Task 1. Sends the array `data`, which is in pinned memory of the host, through a kernel in parts of `part` values (the last part can be
// smaller), and writes the results to the same places of `data`. work(stream, values, first) puts the kernel for one part into the stream.
// It changes the values of the part in the memory of the GPU, and `first` is the place of its first value in the whole array. The function
// may use the memory for three parts on the GPU (allocated with stream-ordered buffers such as cuda::make_device_buffer), and it returns
// when everything is done.
using Work = void (*)(cuda::stream_ref stream, span<float> values, std::size_t first);
void process(cuda::device_ref device, span<float> data, std::size_t part, Work work);

// Task 2. Writes `keys` in sorted order to `sorted`. Both arrays have the same size and are in pinned memory of the host. The function may
// use at most `memory` bytes of the GPU (at least 4 MB, allocated with stream-ordered buffers such as cuda::make_device_buffer), and the
// keys can be a lot larger than this. It may change the array `keys`, for example to keep the sorted runs there, but it has no other memory
// of this size on the host. It returns when everything is done.
void sort_large(cuda::device_ref device, span<std::uint32_t> keys, span<std::uint32_t> sorted, std::size_t memory);

// A plate of metal that is divided by rows. The arrays of GPU g have rows[g] + 2 rows with `width` values. The first one is a copy of the
// last row of the part above, then come the rows[g] rows of this part (at least one), and the last one is a copy of the first row of the
// part below. The part 0 has the upper edge of the plate in its first row, and the last part has the lower edge in its last row. The edges
// don't change, and they are already in both arrays, `now` and `next`.
struct Plate {
    std::size_t width = 0;
    std::vector<std::size_t> rows;
    std::vector<cuda::device_buffer<float>> now, next;
};

// Task 3. Does `steps` steps of the heat equation. At the end, the new values of all rows of the parts are in `now`. The values of `next`
// and of the copied rows don't matter then. (You can use std::swap for the buffers.)
void heat(Gpus& gpus, Plate& plate, int steps);

// The parts of an array: parts[g] is in the memory of GPU g.
using Parts = std::vector<span<std::uint32_t>>;

// Task 4. Copies data[root] to all other GPUs. All spans have the same size.
void broadcast(Gpus& gpus, const Parts& data, int root);

// Task 5. At the end, data[g][i] is the sum data[0][i] + data[1][i] + ... modulo 2^32 on each GPU g. All spans have the same size. Each GPU
// sends its messages only to the next one, and the last GPU to the first one.
void all_reduce(Gpus& gpus, const Parts& data);

// Task 6. Does `rounds` steps of k-means for an image whose pixels are divided between the GPUs. The spans of `colours` have the same size
// and the same values, and at the end each of them has the new colours. communicators[g] is the communicator of NCCL for GPU g.
void kmeans(Gpus& gpus, const Communicators& communicators, const Parts& pixels, const Parts& colours, int rounds);

// Task 7. Sorts the keys of all GPUs together. The parts can have different sizes, and they keep them: at the end, part 0 has the smallest
// keys.front().size() keys in sorted order, part 1 has the ones after them, and so on.
void sort_keys(Gpus& gpus, const Parts& keys);

// A message of a plan: `bytes` bytes of the data go from one GPU to another, beginning with byte `first`.
struct Message {
    int from, to;
    std::size_t first, bytes;
};

// Task 8. The messages that bring `bytes` bytes (at least 1) from GPU 0 to all others as fast as possible in the model of `link`. A GPU sends
// its messages in the order of the plan, and it receives them in this order.
[[nodiscard]] std::vector<Message> plan_broadcast(int gpus, std::size_t bytes, Link link);

// The time of such a plan in the model. A message starts when its GPU has all bytes of the message and has sent all its earlier messages,
// and when the other GPU has received all its earlier ones. The function throws an exception if one of the GPUs doesn't get all bytes, or
// if it sends bytes that no earlier message has brought to it.
[[nodiscard]] double plan_seconds(int gpus, std::size_t bytes, Link link, const std::vector<Message>& plan);

// Simple versions for comparison (baseline.cu). The benchmarks compare your speed with them.
namespace baseline {

// One part after the other: a copy to the GPU, the kernel, and a copy back.
void process(cuda::device_ref device, span<float> data, std::size_t part, Work work);

// Sorts one part after the other on the GPU, and merges the runs on the host with a heap.
void sort_large(cuda::device_ref device, span<std::uint32_t> keys, span<std::uint32_t> sorted, std::size_t memory);

// Waits after each step, and copies the rows at the borders over the memory of the host.
void heat(Gpus& gpus, Plate& plate, int steps);

// The GPU `root` sends its data to one GPU after the other.
void broadcast(Gpus& gpus, const Parts& data, int root);

// All GPUs send their data to GPU 0, and it sends the sums back to each of them.
void all_reduce(Gpus& gpus, const Parts& data);

// The host adds the sums of the GPUs, and sends them back to each of them.
void kmeans(Gpus& gpus, const Communicators& communicators, const Parts& pixels, const Parts& colours, int rounds);

// GPU 0 gets all keys, sorts them, and sends each GPU its part.
void sort_keys(Gpus& gpus, const Parts& keys);

// GPU 0 sends everything to one GPU after the other.
[[nodiscard]] std::vector<Message> plan_broadcast(int gpus, std::size_t bytes, Link link);

}  // namespace baseline

}  // namespace w48
