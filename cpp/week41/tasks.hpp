// Week 41: the functions that you write. Each one is in its own file (task1_blend.cu, ...). The tests are in
// test.cpp and the speed goals in bench.cpp.
//
// The functions of the tasks 1, 2, 4, 6, 7 and 8 start kernels on `stream`. They don't have to wait for them:
// the caller does this. All spans of these functions are in the memory of the GPU.
#pragma once
#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>
#include <span>

#include "mandelbrot.hpp"

namespace w41 {

using cuda::std::span;

// One pixel: 4 bytes in the order R, G, B, A.
struct alignas(4) Rgba {
    std::uint8_t r, g, b, a;
    friend bool operator==(const Rgba&, const Rgba&) = default;
};

// Task 1. Draws the image `top` over the image `bottom`: every byte c of out[i] (r, g, b and a) is
// (c_top * A + c_bottom * (255 - A) + 127) / 255, where A = top[i].a.
void blend(cuda::stream_ref stream, span<const Rgba> top, span<const Rgba> bottom, span<Rgba> out);

// Task 2. Which thread computes which pixel? An image has width * height pixels, and blocks of 16 x 16 threads
// compute it, one thread for each pixel. Each thread writes its own place into out[y * width + x]. The width and
// the height can be any numbers from 1 on: at the right and the lower border, some threads have no pixel.
struct alignas(16) Place {
    std::int32_t block_x, block_y;  // the block of the grid
    std::int32_t warp, lane;        // the warp in the block, and the lane in the warp
    friend bool operator==(const Place&, const Place&) = default;
};
void places(cuda::stream_ref stream, int width, int height, span<Place> out);

// Task 3. How busy are the lanes? This function runs on the host. The pixel (x, y) of an image needs
// steps[y * width + x] steps of a loop. One warp computes a rectangle of warp_width * warp_height = 32 pixels, and
// it stays in the loop until its last lane is done. The result is the share of the lanes that do useful work:
// the sum of all steps, divided by 32 * (the sum over all warps of the largest number of steps in the warp).
// The width is a multiple of warp_width, and the height a multiple of 32 / warp_width. If no pixel has a step: 1.
[[nodiscard]] double busy_lanes(std::span<const std::uint32_t> steps, int width, int height, int warp_width);

// Task 4. The Mandelbrot set: out[y * width + x] is mandelbrot_steps(point_of(view, x, y), limit). These functions
// are in mandelbrot.hpp.
void mandelbrot(cuda::stream_ref stream, View view, int width, int height, std::uint32_t limit, span<std::uint32_t> out);

// Task 5. How many blocks of a kernel fit into one multiprocessor (SM) at the same time? This function runs on the
// host. The chapter gives the rules.
struct Sm {
    int warps, blocks;     // the largest numbers of warps and blocks
    int registers;         // for floats and ints (32 bits), for all threads together
    int shared_bytes;      // shared memory
    int shared_unit;       // a block gets shared memory in units of this size (bytes)
};
struct Kernel {
    int threads;           // in a block
    int registers;         // for each thread
    int shared_bytes;      // for each block
};
[[nodiscard]] int blocks_in_sm(const Kernel& kernel, const Sm& sm);

// Task 6. The average of each value and its two neighbours, out[i] = (in[i-1] + in[i] + in[i+1]) / 3. The first and
// the last value have only one neighbour: out[0] = (in[0] + in[1]) / 2, and in the same way at the end. There are at
// least two values. The code in task6_smooth.cu has three bugs.
void smooth(cuda::stream_ref stream, span<const float> in, span<float> out);

// Task 7. Many small sums: the values of group g are values[starts[g]], ..., values[starts[g + 1] - 1], and out[g] is
// their sum. The number of groups is out.size() = starts.size() - 1. A group can be empty.
void group_sums(cuda::stream_ref stream, span<const std::int32_t> values, span<const std::uint32_t> starts,
                span<std::int64_t> out);

// Task 8. Bodies that attract each other. The acceleration of body i is the sum over all bodies j of
// mass_j * d / (|d|^2 + softening)^(3/2), where d = position_j - position_i. A body doesn't attract itself, because
// d = 0. The results can have a relative error of 0.0001.
struct alignas(16) Body {
    float x, y, z, mass;
};
struct alignas(16) Acceleration {
    float x, y, z, unused;
};
void accelerations(cuda::stream_ref stream, span<const Body> bodies, float softening, span<Acceleration> out);

// Simple versions for comparison (baseline.cu and baseline.cpp). The benchmarks compare your speed with them.
namespace baseline {
void blend(std::span<const Rgba> top, std::span<const Rgba> bottom, std::span<Rgba> out);  // on the host, with all cores
void mandelbrot(cuda::stream_ref stream, View view, int width, int height, std::uint32_t limit, span<std::uint32_t> out);
void group_sums(cuda::stream_ref stream, span<const std::int32_t> values, span<const std::uint32_t> starts,
                span<std::int64_t> out);
void accelerations(cuda::stream_ref stream, span<const Body> bodies, float softening, span<Acceleration> out);
}  // namespace baseline

}  // namespace w41
