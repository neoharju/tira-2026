// Static sm_86 PTX + SASS contract kernel for Week 54 (verified automatically by check_sass.py).
// Compiled into a fatbin with -gencode arch=compute_86,code=[sm_86,compute_86] on any host.
// Enforces: zero STL/LDL register spills, zero I2F in Marlin dequant, LOP3/PRMT/HADD2,
// REDUX.SUM/REDUX.MAX, .cg/.cs/L2::256B cache modifiers, Uniform Datapath (ULDC), and nanosleep.
#include <cuda_fp16.h>

#include <cstdint>

#include "ptx_helpers.hpp"

extern "C" __global__ void w54_sm86_alchemy_contract(
    const float* __restrict__ table, const int* __restrict__ idx, const float* __restrict__ scale,
    float* __restrict__ out_f, const std::uint32_t* __restrict__ q4_in, std::uint32_t scale_h2,
    uint4* __restrict__ h_out, const int* __restrict__ idata, int* __restrict__ odata,
    std::uint32_t* __restrict__ flag_ptr) {
    const int tid = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);

    // 1. Explicit cache modifiers (.cg bypass L1, .L2::256B.cs streaming load, .cs streaming store)
    const int index = w54::ptx::ld_global_cs_i32(idx + tid);
    const float tval = w54::ptx::ld_global_cg(table + index);
    const float sval = w54::ptx::ld_global_cs_f32(scale + tid);
    w54::ptx::st_global_cs_f32(out_f + tid, tval * sval);

    // 2. Marlin INT4 -> FP16 bit-level register alchemy (PRMT + LOP3 + sub.f16x2 + mul.f16x2, zero I2F)
    std::uint32_t unpacked[4];
    w54::ptx::marlin_unpack_u4x8(q4_in[tid], scale_h2, unpacked);
    w54::ptx::st_global_cs_v4(h_out + tid, uint4{unpacked[0], unpacked[1], unpacked[2], unpacked[3]});

    // 3. Hardware warp reductions via redux.sync.add / redux.sync.max
    const int v = idata[tid];
    const int rsum = w54::ptx::redux_add_s32(v);
    const int rmax = w54::ptx::redux_max_s32(v);
    if ((tid & 31) == 0) {
        odata[(tid >> 5) * 2 + 0] = rsum;
        odata[(tid >> 5) * 2 + 1] = rmax;
    }

    // 4. Scoped GPU memory ordering + nanosleep backoff
    if (tid == 0) {
        if (w54::ptx::ld_acquire_gpu_u32(flag_ptr) == 0u) {
            w54::ptx::nanosleep_u32(64u);
        }
        w54::ptx::st_release_gpu_u32(flag_ptr, 1u);
    }
}
