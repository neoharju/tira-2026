// The Mandelbrot set, for the host and for the GPU. Both compute exactly the same numbers, because the code says itself
// where a multiplication and an addition have one rounding together (fma). Without this, each compiler decides it alone.
#pragma once
#include <cstdint>
#include <cuda/std/cmath>

#ifdef __CUDACC__
#define W41_BOTH __host__ __device__
#else
#define W41_BOTH
#endif

namespace w41 {

struct Point {
    float x, y;
};

// The part of the plane that the image shows: the pixel (0, 0) is the point (left, top), and the next pixel is `step` away.
struct View {
    float left, top, step;
};
[[nodiscard]] W41_BOTH inline Point point_of(View view, int x, int y) {
    return {cuda::std::fma(static_cast<float>(x), view.step, view.left), cuda::std::fma(static_cast<float>(y), view.step, view.top)};
}

// Replaces z by z * z + c.
W41_BOTH inline void next(Point& z, Point c) {
    const float x = cuda::std::fma(z.x, z.x, -(z.y * z.y)) + c.x;
    z.y = cuda::std::fma(2 * z.x, z.y, c.y);
    z.x = x;
}

// True if z is so far from 0 that it never comes back.
[[nodiscard]] W41_BOTH inline bool outside(Point z) { return cuda::std::fma(z.x, z.x, z.y * z.y) > 4.0f; }

// The number of steps until z is outside, but at most `limit`.
[[nodiscard]] W41_BOTH inline std::uint32_t mandelbrot_steps(Point c, std::uint32_t limit) {
    Point z{0, 0};
    std::uint32_t steps = 0;
    while (steps < limit && !outside(z)) {
        next(z, c);
        ++steps;
    }
    return steps;
}

}  // namespace w41
