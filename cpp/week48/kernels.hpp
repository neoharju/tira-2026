// The kernels for the tasks of this week are ready: a sort, a merge, a sum, a step of the heat equation and a step of k-means. Each function
// puts its work into the stream and doesn't wait. All spans are in the memory of the GPU that the stream belongs to.
#pragma once
#include <cstddef>
#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>

namespace w48 {

using cuda::std::span;

// Sorts `keys` with the radix sort of CUB. `other` is a second array of the same size, and `room` has at least sort_room(keys.size())
// bytes. The result is the array with the sorted keys: this can be `keys` or `other`, and the values of the other one don't matter any more.
[[nodiscard]] span<std::uint32_t> sort(cuda::stream_ref stream, span<std::uint32_t> keys, span<std::uint32_t> other, span<std::byte> room);
[[nodiscard]] std::size_t sort_room(std::size_t n);

// Merges two sorted arrays with the merge of CUB (week 43). `merged` has a.size() + b.size() places, and none of them is in a or b.
void merge(cuda::stream_ref stream, span<const std::uint32_t> a, span<const std::uint32_t> b, span<std::uint32_t> merged);

// Adds numbers[i] to sums[i] for each i, modulo 2^32.
void add(cuda::stream_ref stream, span<const std::uint32_t> numbers, span<std::uint32_t> sums);

// One step of the heat equation for the rows first ... last - 1 of a plate: each value of `next` becomes the average of the four
// neighbours that it has in `now`. A row has `width` values. The first and the last value of a row belong to the edge of the plate, and
// they don't change.
void heat_rows(cuda::stream_ref stream, std::size_t width, span<const float> now, span<float> next, std::size_t first, std::size_t last);

// A step of k-means for the pixels of an image has two halves. A pixel is red + green * 2^8 + blue * 2^16, and there are 1 to 256 colours.
// The first function looks for the nearest colour of each pixel. Then sums[4c], sums[4c + 1] and sums[4c + 2] are the sums of red, green
// and blue over the pixels that belong to colour c, and sums[4c + 3] is their number. (The old values of `sums` don't matter.) The second
// one makes the average of its pixels the new value of each colour. A colour without pixels stays as it is.
void add_pixels(cuda::stream_ref stream, span<const std::uint32_t> pixels, span<const std::uint32_t> colours, span<std::uint64_t> sums);
void new_colours(cuda::stream_ref stream, span<const std::uint64_t> sums, span<std::uint32_t> colours);

// Two kernels for task 1. The new value depends on the old one and on its place in the whole array. The first kernel is short, for the tests.
// The second one takes about as long as a copy of the values over PCIe 3 with 8 lanes, for the benchmark.
void short_work(cuda::stream_ref stream, span<float> values, std::size_t first);
void long_work(cuda::stream_ref stream, span<float> values, std::size_t first);

}  // namespace w48
