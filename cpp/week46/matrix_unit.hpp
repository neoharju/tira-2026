// The instruction of the matrix units (tensor cores) that this week uses, as a function for a kernel (see week 45). Your
// solution doesn't change this file.
#pragma once
#include <cstdint>

namespace w46 {

// c += a * b, where a has 8 x 16 numbers from 0 to 255, b has 16 x 8 and c has 8 x 8 integers with 32 bits. A register has
// four numbers of a or b, the first one in the lowest 8 bits. All 32 lanes of a warp have to call this function together. With
// g = lane / 4 and t = lane % 4, a lane has these numbers:
//
// a: row g, columns 4 * t to 4 * t + 3
// b: column g, rows 4 * t to 4 * t + 3
// c: row g, columns 2 * t (in c[0]) and 2 * t + 1 (in c[1])
__device__ __forceinline__ void mma_8x8x16(int (&c)[2], std::uint32_t a, std::uint32_t b) {
    asm volatile("mma.sync.aligned.m8n8k16.row.col.s32.u8.u8.s32 {%0,%1}, {%2}, {%3}, {%0,%1};" : "+r"(c[0]), "+r"(c[1]) : "r"(a), "r"(b));
}

}  // namespace w46
