// Task 5: 8-bit numbers in the format E4M3. The eight bits of a number are s eeee mmm: a sign s, an exponent e and a fraction m.
//
//   (-1)^s * 2^(e - 7) * (1 + m / 8)   if e > 0
//   (-1)^s * 2^(-6) * (m / 8)          if e = 0
//
// The codes with e = 15 and m = 7 (0x7f and 0xff) are not numbers (NaN). There is no infinity. The largest number is 448.
//
// Both functions have to work on the host, on the GPU and in constant expressions.
#pragma once
#if __has_include(<cuda_runtime_api.h>)
#include <cuda_runtime_api.h>
#elif !defined(__host__)
#define __host__
#define __device__
#endif

#include <cstdint>
#include <cuda/std/bit>

namespace w45 {

// The value of a code, and NaN for the two codes that are not numbers.
[[nodiscard]] __host__ __device__ constexpr float from_e4m3(std::uint8_t code) { return code; }

// The code of the number that is nearest to x. If x is in the middle between two numbers, it's the one whose last bit is 0. The
// largest numbers are 448 and -448, also for an x that is much larger or infinite. The sign of x stays, also if the result is 0.
// NaN gets the code 0x7f or 0xff.
[[nodiscard]] __host__ __device__ constexpr std::uint8_t to_e4m3(float x) { return static_cast<std::uint8_t>(cuda::std::bit_cast<std::uint32_t>(x) >> 24); }

}  // namespace w45
