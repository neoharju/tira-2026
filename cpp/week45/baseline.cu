// The simple versions, and the product with one buffer.
#include <mma.h>

#include <cuda/launch>
#include <cuda/std/cstring>
#include <cuda/std/memory>

#include "matrix_unit.hpp"
#include "tasks.hpp"

namespace w45::baseline {

namespace {

__device__ float to_float(float x) { return x; }
__device__ float to_float(half x) { return __half2float(x); }

// Each thread computes one number of c.
template <class T>
__global__ void product_kernel(Shape shape, span<const T> a, span<const T> b, span<float> c) {
    const auto place = static_cast<int>(cuda::gpu_thread.rank(cuda::grid));
    const int i = place / shape.n, j = place % shape.n;
    float sum = 0;
    for (int k = 0; k < shape.k; ++k) sum += to_float(a[i * shape.k + k]) * to_float(b[k * shape.n + j]);
    c[place] = sum;
}

// The same for integers in blocks with their own scales. The products of a block are added as integers.
__global__ void blocks_kernel(Shape shape, Blocks a, Blocks b, span<float> c) {
    const auto place = static_cast<int>(cuda::gpu_thread.rank(cuda::grid));
    const int first_a = place / shape.n * shape.k, first_b = place % shape.n * shape.k;
    float sum = 0;
    for (int k = 0; k < shape.k; k += 32) {
        int part = 0;
        for (int e = 0; e < 32; ++e) part += a.values[first_a + k + e] * b.values[first_b + k + e];
        sum += scalbnf(static_cast<float>(part), a.exponents[(first_a + k) / 32] + b.exponents[(first_b + k) / 32]);
    }
    c[place] = sum;
}

// Each warp computes 16 x 16 numbers of c. It loads the pieces of a and b directly from the memory of the GPU.
__global__ void wmma_kernel(Shape shape, span<const half> a, span<const half> b, span<float> c) {
    namespace wmma = nvcuda::wmma;
    const auto warp = static_cast<int>(cuda::warp.rank(cuda::grid));
    const int row = warp / (shape.n / 16) * 16, column = warp % (shape.n / 16) * 16;
    wmma::fragment<wmma::matrix_a, 16, 16, 16, half, wmma::row_major> a_part;
    wmma::fragment<wmma::matrix_b, 16, 16, 16, half, wmma::row_major> b_part;
    wmma::fragment<wmma::accumulator, 16, 16, 16, float> sum;
    wmma::fill_fragment(sum, 0.0f);
    for (int k = 0; k < shape.k; k += 16) {
        wmma::load_matrix_sync(a_part, &a[row * shape.k + k], shape.k);
        wmma::load_matrix_sync(b_part, &b[k * shape.n + column], shape.n);
        wmma::mma_sync(sum, a_part, b_part, sum);
    }
    wmma::store_matrix_sync(&c[row * shape.n + column], sum, shape.n, wmma::mem_row_major);
}

// A block computes a tile of c with 128 rows and 256 columns, and each of its 8 warps computes 64 x 64 numbers of this tile.
// The block goes through the direction k in steps of 8.
constexpr int rows = 128, columns = 256, depth = 8;

template <class T>
__device__ __forceinline__ void copy16(const T* from, T* to) {
    cuda::std::memcpy(cuda::std::assume_aligned<16>(to), cuda::std::assume_aligned<16>(from), 16);
}

__device__ __forceinline__ void store_pair(float* to, float x, float y) {
    const float pair[2] = {x, y};
    cuda::std::memcpy(cuda::std::assume_aligned<8>(to), pair, sizeof pair);
}

__global__ void one_buffer_kernel(Shape shape, span<const half> a, span<const half> b, span<float> c) {
    __shared__ alignas(16) half a_tile[rows][depth];
    __shared__ alignas(16) half b_tile[depth][columns];
    const auto thread = static_cast<int>(cuda::gpu_thread.rank(cuda::block));
    const int lane = thread % 32, warp = thread / 32;
    const int first_row = static_cast<int>(blockIdx.y) * rows, first_column = static_cast<int>(blockIdx.x) * columns;
    const int warp_row = warp / 4 * 64, warp_column = warp % 4 * 64;

    // The sums of this lane: 4 x 8 pieces of c with 16 x 8 numbers, and 4 numbers of each piece.
    float sum[4][8][4] = {};
    for (int k = 0; k < shape.k; k += depth) {
        // Each thread copies 16 bytes (8 numbers) of b, and the first 128 threads also copy 16 bytes of a.
        if (thread < rows) copy16(&a[(first_row + thread) * shape.k + k], a_tile[thread]);
        const int from_row = thread / 32, from_column = thread % 32 * 8;
        copy16(&b[(k + from_row) * shape.n + first_column + from_column], &b_tile[from_row][from_column]);
        __syncthreads();

        // The warp loads 64 rows of a (8 pieces) and 64 columns of b (8 pieces). Then it multiplies.
        std::uint32_t a_part[2][4], b_part[2][4];
#pragma unroll
        for (int half_tile = 0; half_tile < 2; ++half_tile) {
            load_pieces(a_part[half_tile], a_tile[warp_row + 32 * half_tile + lane]);
            load_pieces_transposed(b_part[half_tile], &b_tile[lane % 8][warp_column + 32 * half_tile + lane / 8 * 8]);
        }
#pragma unroll
        for (int p = 0; p < 4; ++p) {
#pragma unroll
            for (int q = 0; q < 8; ++q) mma_16x8x8(sum[p][q], {a_part[p / 2][p % 2 * 2], a_part[p / 2][p % 2 * 2 + 1]}, b_part[q / 4][q % 4]);
        }
        __syncthreads();
    }

    // Each lane has the numbers of two rows of a piece, and in both rows the same two columns.
#pragma unroll
    for (int p = 0; p < 4; ++p) {
#pragma unroll
        for (int q = 0; q < 8; ++q) {
            const int row = first_row + warp_row + 16 * p + lane / 4, column = first_column + warp_column + 8 * q + lane % 4 * 2;
            store_pair(&c[row * shape.n + column], sum[p][q][0], sum[p][q][1]);
            store_pair(&c[(row + 8) * shape.n + column], sum[p][q][2], sum[p][q][3]);
        }
    }
}

}  // namespace

void multiply(cuda::stream_ref stream, Shape shape, span<const float> a, span<const float> b, span<float> c) {
    cuda::launch(stream, cuda::distribute<256>(c.size()), product_kernel<float>, shape, a, b, c);
}

void multiply(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) {
    cuda::launch(stream, cuda::distribute<256>(c.size()), product_kernel<half>, shape, a, b, c);
}

void multiply_blocks(cuda::stream_ref stream, Shape shape, Blocks a, Blocks b, span<float> c) {
    cuda::launch(stream, cuda::distribute<256>(c.size()), blocks_kernel, shape, a, b, c);
}

void multiply_wmma(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) {
    cuda::launch(stream, cuda::distribute<256>(c.size() / 256 * 32), wmma_kernel, shape, a, b, c);  // one warp for 256 numbers
}

void multiply_one_buffer(cuda::stream_ref stream, Shape shape, span<const half> a, span<const half> b, span<float> c) {
    const auto config = cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(dim3(shape.n / columns, shape.m / rows)));
    cuda::launch(stream, config, one_buffer_kernel, shape, a, b, c);
}

}  // namespace w45::baseline
