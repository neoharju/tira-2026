// The instructions of the matrix units (tensor cores) that this week uses, as functions for a kernel. C++ has no functions for
// them, so the code has the instructions themselves, in the assembly language PTX. All 32 lanes of a warp have to call a
// function together. Your solution doesn't change this file.
//
// The instructions are described in https://docs.nvidia.com/cuda/parallel-thread-execution/ under mma and ldmatrix.
#pragma once
#include <cuda_fp16.h>

#include <cstdint>

namespace w45 {

// c += a * b, where a has 16 x 8 numbers, b has 8 x 8 and c has 16 x 8. The numbers of a and b have 16 bits, and there are two
// of them in each register: the first one in the lower half. So each lane has 4 numbers of a, 2 of b and 4 of c.
__device__ __forceinline__ void mma_16x8x8(float (&c)[4], const std::uint32_t (&a)[2], std::uint32_t b) {
    asm volatile("mma.sync.aligned.m16n8k8.row.col.f32.f16.f16.f32 {%0,%1,%2,%3}, {%4,%5}, {%6}, {%0,%1,%2,%3};"
                 : "+f"(c[0]), "+f"(c[1]), "+f"(c[2]), "+f"(c[3]) : "r"(a[0]), "r"(a[1]), "r"(b));
}

// c += a * b, where a has 8 x 16 integers with 8 bits, b has 16 x 8 and c has 8 x 8 integers with 32 bits. A register has four
// integers of a or b, the first one in the lowest 8 bits. So each lane has 4 numbers of a, 4 of b and 2 of c.
__device__ __forceinline__ void mma_8x8x16(int (&c)[2], std::uint32_t a, std::uint32_t b) {
    asm volatile("mma.sync.aligned.m8n8k16.row.col.s32.s8.s8.s32 {%0,%1}, {%2}, {%3}, {%0,%1};" : "+r"(c[0]), "+r"(c[1]) : "r"(a), "r"(b));
}

// Loads four pieces of a matrix from the shared memory, one into each register. A piece has 8 rows with 16 bytes: 8 x 8 numbers
// with 16 bits, or 8 x 16 numbers with 8 bits. Each lane gives the address of one row: the lanes 0 to 7 for the first piece,
// the lanes 8 to 15 for the second one, and so on. The address has to be a multiple of 16.
//
// After this, each lane has its part of the pieces, as the instructions above need it. In mma_16x8x8, a[0] is a part of the
// rows 0 to 7 and a[1] a part of the rows 8 to 15, so a needs two pieces, and b needs one. For b, a row of a piece is a column
// of the matrix. If b is stored row by row, use load_pieces_transposed: it's the same, but it also transposes each piece.
__device__ __forceinline__ void load_pieces(std::uint32_t (&d)[4], const void* row) {
    asm volatile("ldmatrix.sync.aligned.m8n8.x4.shared.b16 {%0,%1,%2,%3}, [%4];"
                 : "=r"(d[0]), "=r"(d[1]), "=r"(d[2]), "=r"(d[3]) : "r"(static_cast<std::uint32_t>(__cvta_generic_to_shared(row))) : "memory");
}
__device__ __forceinline__ void load_pieces_transposed(std::uint32_t (&d)[4], const void* row) {
    asm volatile("ldmatrix.sync.aligned.m8n8.x4.trans.shared.b16 {%0,%1,%2,%3}, [%4];"
                 : "=r"(d[0]), "=r"(d[1]), "=r"(d[2]), "=r"(d[3]) : "r"(static_cast<std::uint32_t>(__cvta_generic_to_shared(row))) : "memory");
}

}  // namespace w45
