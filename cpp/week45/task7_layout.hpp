// Task 7: a layout is a function from an index to a place in the memory.
//
// It's a list of modes, and a mode has a size and a step. The index goes through the first mode first. For example, the layout
// {{3, 10}, {2, 1}} has 3 * 2 = 6 elements at the places 0, 10, 20, 1, 11, 21. The library CuTe writes it as (3,2):(10,1).
//
// All functions have to work on the host, on the GPU and in constant expressions.
#pragma once
#include <cuda_fp16.h>

#include <initializer_list>

namespace w45 {

struct Mode {
    int size = 1, step = 0;
    bool operator==(const Mode&) const = default;
};

struct Layout {
    Mode modes[16];
    int count = 0;  // the number of modes

    __host__ __device__ constexpr Layout() = default;
    __host__ __device__ constexpr Layout(std::initializer_list<Mode> list) {
        for (const Mode& mode : list) append(mode);
    }
    __host__ __device__ constexpr void append(Mode mode) { modes[count++] = mode; }
    bool operator==(const Layout&) const = default;
};

// The number of elements. A layout without modes has one element, and its place is 0.
__host__ __device__ constexpr int size(const Layout& layout) {
    int elements = 1;
    for (int m = 0; m < layout.count; ++m) elements *= layout.modes[m].size;
    return elements;
}

// The place of element i, where 0 <= i < size(layout).
__host__ __device__ constexpr int place(const Layout& layout, int i) { return layout.count > 0 ? i * layout.modes[0].step : 0; }

// The same function with as few modes as possible: no mode has the size 1, and no two neighbouring modes can become one mode.
__host__ __device__ constexpr Layout simplify(const Layout& layout) { return layout; }

// The layout r with place(r, i) = place(a, place(b, i)) for each element i of b. All places of b are elements of a. The tests only
// have layouts for which all divisions that you need have no remainder.
__host__ __device__ constexpr Layout compose(const Layout& a, const Layout& b) { return b.count > 0 ? a : b; }

// The places of `layout` are the numbers from 0 to size(layout) - 1, each of them once. The result is the layout r with
// place(r, place(layout, i)) = i for each element i.
__host__ __device__ constexpr Layout inverse(const Layout& layout) { return layout; }

}  // namespace w45
