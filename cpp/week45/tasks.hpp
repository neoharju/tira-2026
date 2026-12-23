// Week 45: the functions that you write. Each one is in its own file (task1_tiles.cu, ...). The tests are in test.cpp and
// the speed goals in bench.cpp.
//
// All functions start kernels on the stream, and all spans are in the memory of the GPU. A function doesn't have to wait for
// its kernels: the caller does this.
//
// A matrix is stored row by row. If it has n columns, the number in row i and column j is at the place i * n + j. Each array
// begins at an address that is a multiple of 256, and no array has more than 2^31 - 1 numbers.
#pragma once
#include <cuda_fp16.h>

#include <cstdint>
#include <cuda/std/span>
#include <cuda/stream>

namespace w45 {

using cuda::std::span;

// The sizes of a product c = a * b. The matrix a has m rows and k columns, b has k rows and n columns, and c has m rows and
// n columns. m and n are multiples of 256, and k is a multiple of 64.
struct Shape {
    int m, n, k;
};

// Task 1. The product of two matrices of floats, with the ordinary arithmetic units.
void multiply(cuda::stream_ref stream, Shape shape, span<const float> a, span<const float> b, span<float> c);

// Task 2. The product of two matrices of 16-bit numbers, with the matrix units and WMMA. The sums are floats.
void multiply_wmma(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);

// Task 3. Many small products: c[i] = a[i] * b[i]. Each a[i] has 16 rows and 8 columns, each b[i] has 8 and 8, and each c[i]
// has 16 and 8. The matrix a[i + 1] comes directly after a[i], and the same is true for b and c. One warp computes one
// product, with the function mma_16x8x8 from matrix_unit.hpp.
void small_products(cuda::stream_ref stream, span<const half> a, span<const half> b, span<float> c);

// Task 4. The same result as in task 2, but the block already loads its next tiles while it still computes with the last ones.
void multiply_two_buffers(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);

// Task 5 is in task5_fp8.hpp: the conversion between floats and 8-bit numbers in the format E4M3.

// Task 6. A matrix of 8-bit integers in which each block has its own scale. A block is 32 numbers next to each other in a row.
// The number at the place p stands for values[p] * 2^exponents[p / 32].
struct Blocks {
    span<const std::int8_t> values;
    span<const std::int8_t> exponents;
};
// Converts floats to such blocks. The exponent of a block is the smallest number e >= -60 for which no number of the block is
// larger than 127 * 2^e (without the signs). Then each number is divided by 2^e and rounded to the nearest integer, and a number
// in the middle between two integers goes to the even one. No number is larger than 2^60, and the size is a multiple of 32.
void quantize(cuda::stream_ref stream, span<const float> in, span<std::int8_t> values, span<std::int8_t> exponents);
// The product of two such matrices. Here b has n rows and k columns, and c[i * n + j] is the product of row i of a and row j
// of b. (So c is a times the transpose of b.) The tests accept the errors that come from another order of the additions.
void multiply_blocks(cuda::stream_ref stream, Shape shape, Blocks a, Blocks b, span<float> c);

// Task 7 is in task7_layout.hpp: layouts, which are functions from an index to a place in the memory.

// Task 8. The same result as in task 2, as fast as you can.
void multiply_fast(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);

// Simple versions for comparison (baseline.cu). The benchmarks compare your speed with them.
namespace baseline {

// One thread for each number of c. It loads all its numbers from the memory of the GPU.
void multiply(cuda::stream_ref stream, Shape shape, span<const float> a, span<const float> b, span<float> c);
void multiply(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);
void multiply_blocks(cuda::stream_ref stream, Shape shape, Blocks a, Blocks b, span<float> c);

// One warp for 16 x 16 numbers of c. It uses the matrix units, but it also loads everything from the memory of the GPU.
void multiply_wmma(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);

// The product with one buffer that is also in task4_two_buffers.cu at the beginning.
void multiply_one_buffer(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c);

}  // namespace baseline

}  // namespace w45
