// Task 6: Mirage MPK-style persistent mega-kernel.
// A single resident grid polls a pinned host-mapped doorbell (cmd_seq / done_seq) via PTX
// ld.acquire.sys + nanosleep.u32, while ALL SM-to-SM coordination resides in device L2/HBM using
// PTX atom.release.gpu / ld.relaxed.gpu polling + final ld.acquire.gpu (~40 ns L2 atomics instead
// of PCIe round-trips!), executing RMSNorm -> Fused Gate/Up + SwiGLU with zero intermediate launches.
#include <cuda_runtime.h>

#include <algorithm>
#include <atomic>
#include <cuda/launch>

#include "ptx_helpers.cuh"
#include "tasks.hpp"

namespace w57 {

namespace {

constexpr int kThreads = 128;  // 4 warps per CTA
constexpr float kLog2E = 1.4426950408889634074f;

// Host-pinned mapped doorbell (only the 2 words crossing PCIe!).
struct alignas(64) HostDoorbell {
    int cmd_seq;   // Host -> GPU: 1..N for request idx (cmd_seq - 1), -1 for shutdown
    int done_seq;  // GPU -> Host: last completed sequence number
};

// Device-resident L2/HBM coordination block (never crosses PCIe!).
struct alignas(64) DeviceSync {
    int dev_cmd_seq;  // CTA 0 -> peer CTAs broadcast slot
    int stage1_done;  // GPU-scope atomic counter: Stage 1 (RMSNorm)
    int stage2_done;  // GPU-scope atomic counter: Stage 2 (Fused Gate/Up + SwiGLU)
};

__device__ __forceinline__ void grid_event_barrier(int* counter, int target) {
    __syncthreads();
    if (threadIdx.x == 0) {
        ptx::atom_add_release_gpu(counter, 1);
        int spins = 0;
        while (ptx::ld_relaxed_gpu(counter) < target) {
            if (++spins > 4) ptx::nanosleep_ns(32u);
        }
        // Single acquire load establishes GPU-scope happens-before with all arriving CTAs.
        (void)ptx::ld_acquire_gpu(counter);
    }
    __syncthreads();
}

__global__ void mpk_persistent_kernel(HostDoorbell* doorbell, DeviceSync* dev_sync,
                                      const MpkRequest* reqs, int num_ctas) {
    const int cta = static_cast<int>(blockIdx.x);
    const int tid = static_cast<int>(threadIdx.x);
    const int lane = tid & 31;
    const int warp = tid >> 5;
    constexpr int kWarpsPerCta = kThreads >> 5;

    __shared__ int s_cmd;
    __shared__ float s_red[4];
    __shared__ alignas(16) float s_norm[512];  // caches RMSNorm output per CTA for Stage 2

    int expected_seq = 1;
    while (true) {
        // 1. Poll host doorbell (CTA 0 polls sys-scope mapped doorbell; peers poll L2 device sync).
        if (tid == 0) {
            int cmd = 0;
            if (cta == 0) {
                for (int guard = 0; guard < 100000000; ++guard) {
                    cmd = ptx::ld_acquire_sys(&doorbell->cmd_seq);
                    if (cmd == expected_seq || cmd < 0) break;
                    ptx::nanosleep_ns(32u);
                }
                ptx::st_release_gpu(&dev_sync->dev_cmd_seq, cmd);
            } else {
                int spins = 0;
                for (int guard = 0; guard < 100000000; ++guard) {
                    cmd = ptx::ld_relaxed_gpu(&dev_sync->dev_cmd_seq);
                    if (cmd == expected_seq || cmd < 0) {
                        cmd = ptx::ld_acquire_gpu(&dev_sync->dev_cmd_seq);
                        break;
                    }
                    if (++spins > 4) ptx::nanosleep_ns(32u);
                }
            }
            s_cmd = cmd;
        }
        __syncthreads();
        if (s_cmd <= 0) break;

        const MpkRequest req = reqs[s_cmd - 1];
        const int target = expected_seq * num_ctas;

        // 2. Stage 1: RMSNorm (executed on CTA 0, synchronized via L2 device event counter).
        if (cta == 0) {
            float sq = 0.0f;
            for (int i = tid; i < req.d; i += kThreads) {
                const float v = req.x[i];
                sq = fmaf(v, v, sq);
            }
#pragma unroll
            for (int off = 16; off > 0; off >>= 1) sq += __shfl_xor_sync(0xffffffffu, sq, off);
            if (lane == 0) s_red[warp] = sq;
            __syncthreads();
            if (tid == 0) {
                const float tot = s_red[0] + s_red[1] + s_red[2] + s_red[3];
                s_red[0] = ptx::rsqrt_nr(tot / static_cast<float>(req.d) + req.eps);
            }
            __syncthreads();
            const float inv = s_red[0];
            for (int i = tid; i < req.d; i += kThreads) {
                req.norm_scratch[i] = req.x[i] * inv * req.gamma[i];
            }
        }
        grid_event_barrier(&dev_sync->stage1_done, target);

        // Cache normalized vector in shared memory on every CTA for fast Stage 2 reads.
        for (int i = tid; i < req.d; i += kThreads) s_norm[i] = req.norm_scratch[i];
        __syncthreads();

        // 3. Stage 2: Vectorized Gate & Up Linear Projections + Fused SwiGLU in ONE pass!
        // Eliminates gate_scratch/up_scratch HBM traffic and an entire grid-wide atomic barrier.
        const int d_v4 = req.d >> 2;
        const bool vec4_ok = ((req.d & 3) == 0);
        for (int row = cta * kWarpsPerCta + warp; row < req.ffn_dim; row += num_ctas * kWarpsPerCta) {
            const float* wg = req.w_gate + static_cast<std::size_t>(row) * req.d;
            const float* wu = req.w_up + static_cast<std::size_t>(row) * req.d;
            float g = 0.0f;
            float u = 0.0f;
            if (vec4_ok) {
                for (int kv = lane; kv < d_v4; kv += 32) {
                    const float4 hv = *reinterpret_cast<const float4*>(&s_norm[kv * 4]);
                    const float4 gv = ptx::ldg_nc_v4(wg + kv * 4);
                    const float4 uv = ptx::ldg_nc_v4(wu + kv * 4);
                    g = fmaf(hv.x, gv.x, fmaf(hv.y, gv.y, fmaf(hv.z, gv.z, fmaf(hv.w, gv.w, g))));
                    u = fmaf(hv.x, uv.x, fmaf(hv.y, uv.y, fmaf(hv.z, uv.z, fmaf(hv.w, uv.w, u))));
                }
            } else {
                for (int k = lane; k < req.d; k += 32) {
                    const float h = s_norm[k];
                    g = fmaf(h, wg[k], g);
                    u = fmaf(h, wu[k], u);
                }
            }
#pragma unroll
            for (int off = 16; off > 0; off >>= 1) {
                g += __shfl_xor_sync(0xffffffffu, g, off);
                u += __shfl_xor_sync(0xffffffffu, u, off);
            }
            if (lane == 0) {
                const float sig = 1.0f / (1.0f + ptx::ex2_approx(-g * kLog2E));
                req.out[row] = g * sig * u;
            }
        }
        grid_event_barrier(&dev_sync->stage2_done, target);

        // 4. CTA 0 releases completion back to the host over PCIe/sys scope.
        if (cta == 0 && tid == 0) {
            ptx::st_release_sys(&doorbell->done_seq, expected_seq);
        }
        __syncthreads();
        ++expected_seq;
    }
}

}  // namespace

void mpk_run_requests(cuda::stream_ref stream, const MpkRequest* requests, int num_requests) {
    if (num_requests <= 0) return;

    int sm_count = 4;
    cudaDeviceGetAttribute(&sm_count, cudaDevAttrMultiProcessorCount, 0);
    const int num_ctas = std::min(sm_count, 8);

    HostDoorbell* h_doorbell = nullptr;
    cudaHostAlloc(&h_doorbell, sizeof(HostDoorbell), cudaHostAllocMapped);
    *h_doorbell = HostDoorbell{0, 0};
    HostDoorbell* d_doorbell = nullptr;
    cudaHostGetDevicePointer(&d_doorbell, h_doorbell, 0);

    DeviceSync* d_sync = nullptr;
    MpkRequest* d_reqs = nullptr;
    cudaMalloc(&d_sync, sizeof(DeviceSync));
    cudaMalloc(&d_reqs, static_cast<std::size_t>(num_requests) * sizeof(MpkRequest));
    cudaMemsetAsync(d_sync, 0, sizeof(DeviceSync), stream.get());
    cudaMemcpyAsync(d_reqs, requests, static_cast<std::size_t>(num_requests) * sizeof(MpkRequest),
                    cudaMemcpyHostToDevice, stream.get());

    // Launch ONE resident persistent mega-kernel for the entire request stream.
    const auto cfg = cuda::make_config(cuda::block_dims<kThreads>(), cuda::grid_dims(num_ctas));
    cuda::launch(stream, cfg, mpk_persistent_kernel, d_doorbell, d_sync, d_reqs, num_ctas);

    std::atomic_ref<int> cmd_seq(h_doorbell->cmd_seq);
    std::atomic_ref<int> done_seq(h_doorbell->done_seq);

    for (int seq = 1; seq <= num_requests; ++seq) {
        cmd_seq.store(seq, std::memory_order_release);
        while (done_seq.load(std::memory_order_acquire) < seq) {
#if defined(__x86_64__)
            asm volatile("pause" ::: "memory");
#endif
        }
    }

    // Deterministic shutdown token so the persistent grid exits cleanly.
    cmd_seq.store(-1, std::memory_order_release);
    stream.sync();

    cudaFree(d_reqs);
    cudaFree(d_sync);
    cudaFreeHost(h_doorbell);
}

}  // namespace w57
