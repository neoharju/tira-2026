// Task 3: Marlin INT4 -> FP16 register dequantizer in inline PTX (prmt.b32 + lop3.b32 + sub.f16x2).
#include <cuda/launch>

#include "ptx_helpers.hpp"
#include "tasks.hpp"

namespace w54 {

namespace {

__global__ void marlin_dequant_pow2_kernel(const std::uint32_t* __restrict__ packed,
                                           const half* __restrict__ scales, uint4* __restrict__ out4,
                                           int num_words, int group_shift) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= num_words) return;

    const std::uint32_t w = __ldg(packed + idx);
    const half s = __ldg(scales + (idx >> group_shift));
    const half2 s2 = __half2half2(s);
    const std::uint32_t scale_h2 = *reinterpret_cast<const std::uint32_t*>(&s2);

    std::uint32_t h[4];
    ptx::marlin_unpack_u4x8(w, scale_h2, h);
    ptx::st_global_cs_v4(out4 + idx, uint4{h[0], h[1], h[2], h[3]});
}

__global__ void marlin_dequant_generic_kernel(const std::uint32_t* __restrict__ packed,
                                              const half* __restrict__ scales, uint4* __restrict__ out4,
                                              int num_words, int words_per_group) {
    const int idx = static_cast<int>(blockIdx.x * blockDim.x + threadIdx.x);
    if (idx >= num_words) return;

    const std::uint32_t w = __ldg(packed + idx);
    const half s = __ldg(scales + (idx / words_per_group));
    const half2 s2 = __half2half2(s);
    const std::uint32_t scale_h2 = *reinterpret_cast<const std::uint32_t*>(&s2);

    std::uint32_t h[4];
    ptx::marlin_unpack_u4x8(w, scale_h2, h);
    ptx::st_global_cs_v4(out4 + idx, uint4{h[0], h[1], h[2], h[3]});
}

}  // namespace

void marlin_dequant_int4(cuda::stream_ref stream, span<const std::uint32_t> packed, span<const half> scales,
                         span<half> out, int group_size) {
    const int num_words = static_cast<int>(packed.size());
    const int words_per_group = group_size / 8;
    if ((words_per_group & (words_per_group - 1)) == 0) {
        const int shift = __builtin_ctz(static_cast<unsigned>(words_per_group));
        cuda::launch(stream, cuda::distribute<256>(num_words), marlin_dequant_pow2_kernel, packed.data(),
                     scales.data(), reinterpret_cast<uint4*>(out.data()), num_words, shift);
    } else {
        cuda::launch(stream, cuda::distribute<256>(num_words), marlin_dequant_generic_kernel, packed.data(),
                     scales.data(), reinterpret_cast<uint4*>(out.data()), num_words, words_per_group);
    }
}

}  // namespace w54
