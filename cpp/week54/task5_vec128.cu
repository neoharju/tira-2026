// Task 5: Vectorized 128-bit PTX loads/stores (ld.global.nc.v4.u32 / st.global.cs.v4.u32)
// with stride-strength-reduced pointer stepping (no IMAD.WIDE in the loop body).
#include <cuda/launch>

#include <algorithm>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

__global__ void vec128_axpby_kernel(float alpha, const float4* __restrict__ a, float beta,
                                    const float4* __restrict__ b, float4* __restrict__ out,
                                    std::size_t n4) {
    const std::size_t tid = static_cast<std::size_t>(blockIdx.x) * blockDim.x + threadIdx.x;
    const std::size_t stride = static_cast<std::size_t>(gridDim.x) * blockDim.x;

    const float4* pa = a + tid;
    const float4* pb = b + tid;
    float4* po = out + tid;
    const float4* const end = a + n4;

    while (pa < end) {
        const uint4 raw_a = ptx::ld_global_nc_v4(pa);
        const uint4 raw_b = ptx::ld_global_nc_v4(pb);
        const float4 va = *reinterpret_cast<const float4*>(&raw_a);
        const float4 vb = *reinterpret_cast<const float4*>(&raw_b);
        const float4 res{
            fmaf(alpha, va.x, beta * vb.x),
            fmaf(alpha, va.y, beta * vb.y),
            fmaf(alpha, va.z, beta * vb.z),
            fmaf(alpha, va.w, beta * vb.w),
        };
        ptx::st_global_cs_v4(po, *reinterpret_cast<const uint4*>(&res));
        pa += stride;
        pb += stride;
        po += stride;
    }
}

}  // namespace

void vec128_axpby(cuda::stream_ref stream, float alpha, span<const float> a, float beta, span<const float> b,
                  span<float> out) {
    const std::size_t n4 = out.size() / 4;
    if (n4 == 0) return;
    const int blocks = static_cast<int>(std::min<std::size_t>((n4 + 255) / 256, 2048));
    cuda::launch(stream, cuda::make_config(cuda::block_dims<256>(), cuda::grid_dims(blocks)),
                 vec128_axpby_kernel, alpha, reinterpret_cast<const float4*>(a.data()), beta,
                 reinterpret_cast<const float4*>(b.data()), reinterpret_cast<float4*>(out.data()), n4);
}

}  // namespace w54
