// Week 50: Where GCC 16 Stops — Frontend, ABI & Microarchitecture Forensics.
// Standalone Intel-syntax .S kernels, rdtscp latency/throughput benches,
// register-spill elimination, DSB 32B alignment, bidirectional cmov/branch,
// asm goto hot/cold out-of-lining, vpternlogd/vpshufb Q4 unpacking, and
// llvm-mca port-balanced FMA scheduling.
#pragma once

#include <cstddef>
#include <cstdint>
#include <span>

namespace w50 {

// Task 1: Standalone Intel-syntax .S System V AMD64 ABI kernel (6 register
// arguments + 7th stack argument + all 6 callee-saved GPRs preserved).
// Computes: (seed + sum_{i=0}^{n-1} fold128((a[i] ^ mask) * (b[i] + bias))) ^ scale
// where fold128(lo, hi) = lo ^ hi in wrapping 64-bit arithmetic.
std::uint64_t abi_mix(std::span<const std::uint64_t> a, std::span<const std::uint64_t> b,
                      std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                      std::uint64_t seed);

// Verifies via an assembly canary wrapper that w50_abi_mix preserves rbx, rbp,
// r12, r13, r14, and r15 bit-for-bit across the call.
bool abi_verify_callee_saved(std::span<const std::uint64_t> a, std::span<const std::uint64_t> b,
                             std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                             std::uint64_t seed, std::uint64_t& result_out);

// Task 2: Serialized LFENCE+RDTSC / RDTSCP+LFENCE instruction latency and
// reciprocal throughput measurements (both raw TSC ticks/op and core-clock
// cycles/op calibrated against the 1-cycle scalar ADD dependency chain).
struct MicroArchMetrics {
    double add_lat_tsc = 0.0;
    double add_tput_tsc = 0.0;
    double imul_lat_tsc = 0.0;
    double imul_tput_tsc = 0.0;
    double fma_lat_tsc = 0.0;
    double fma_tput_tsc = 0.0;

    double add_lat_cycles = 0.0;   // calibrated to 1.0
    double add_tput_cycles = 0.0;  // ~0.25 on Skylake/Comet Lake
    double imul_lat_cycles = 0.0;  // ~3.0 on Skylake/Comet Lake
    double imul_tput_cycles = 0.0; // ~1.0 on Skylake/Comet Lake
    double fma_lat_cycles = 0.0;   // ~4.0 on Skylake/Comet Lake
    double fma_tput_cycles = 0.0;  // ~0.5 on Skylake/Comet Lake
};

MicroArchMetrics measure_microarch(std::uint64_t iters = 2000);

// Task 3: Zero-spill 7x16 FP32 FMA accumulation (14 accumulators + 1 B_half +
// 1 A_bcast = 16/16 YMM pinned) eliminating a genuine GCC 16 LRA stack spill
// (-120[rsp]) via live-range splitting across B halves.
// A has K*7 floats (row k: A[k*7 + 0..6]), B has K*16 floats (row k: B[k*16 + 0..15]),
// C receives 7*16 floats.
void fma_7x16_nospill(std::size_t K, const float* A, const float* B, float* C);

// Task 4: Pure DSB 32-byte fetch-window alignment cliff on identical instructions.
// Computes a frontend-bound paired checksum over uint32_t pairs in two kernels
// with BYTE-FOR-BYTE IDENTICAL 5-uop (21-byte) loop bodies:
// dsb_misaligned (starts at 32B+20, straddling a 32B boundary -> 2 DSB windows, 2.00 cyc/iter)
// vs dsb_aligned (.p2align 5, fits inside ONE 32B DSB window -> 1.25 cyc/iter = 1.60x!).
std::uint64_t dsb_misaligned(std::span<const std::uint32_t> data);
std::uint64_t dsb_aligned(std::span<const std::uint32_t> data);

// Task 5: Bidirectional cmov vs branch surgery.
// Part A: Unpredictable 50/50 stateful loop where GCC 16 branches -> forced cmov in .S.
std::uint64_t select_unpredictable(std::span<const std::int64_t> a,
                                   std::span<const std::uint64_t> b,
                                   std::int64_t thresh);

// Part B: 99.9%-biased running argmax where GCC 16 emits cmov -> forced branch in .S.
struct ArgMax {
    std::int64_t value = 0;
    std::size_t index = 0;
    friend bool operator==(const ArgMax&, const ArgMax&) = default;
};
ArgMax argmax_biased(std::span<const std::int64_t> a);

// Task 6: asm goto hot/cold out-of-lining placing rare overflow/range error
// handling in .subsection 1 away from the hot loop's L1i/DSB lines.
struct CheckedResult {
    std::int64_t sum = 0;
    std::size_t error_count = 0;
    std::size_t first_error_index = 0;
    friend bool operator==(const CheckedResult&, const CheckedResult&) = default;
};
CheckedResult checked_accumulate(std::span<const std::int64_t> values, std::int64_t max_abs);

// Task 7: 4-bit quantized LLM weight block unpacking (Q4_0 layout: 32 weights
// per 16-byte payload; low nibbles = weights 0..15, high nibbles = weights 16..31,
// signed weight = scale * (nibble - 8)).
// Runtime-dispatches between AVX-512 vpternlogd (.S) and AVX2 vpshufb (.S).
struct alignas(4) Q4Block {
    float scale;
    std::uint8_t qs[16];
};
void unpack_q4_blocks(std::span<const Q4Block> blocks, std::span<float> out);
void unpack_q4_blocks_avx2(std::span<const Q4Block> blocks, std::span<float> out);
bool has_unpack_avx512_symbol() noexcept;

// Task 8: llvm-mca-informed port-balanced 8-chain FMA microkernel computing
// both energy sum(x[i]^2) and dot product sum(x[i] * y[i]) in one pass,
// saturating Skylake/Comet Lake FMA ports 0 & 1 and load ports 2 & 3.
struct DualDotResult {
    double sum_xx = 0.0;
    double sum_xy = 0.0;
};
DualDotResult dual_dot_energy(std::span<const float> x, std::span<const float> y);

namespace baseline {
std::uint64_t abi_mix(std::span<const std::uint64_t> a, std::span<const std::uint64_t> b,
                      std::uint64_t scale, std::uint64_t bias, std::uint64_t mask,
                      std::uint64_t seed);
void fma_7x16_nospill(std::size_t K, const float* A, const float* B, float* C);
std::uint64_t dsb_checksum(std::span<const std::uint32_t> data);
std::uint64_t select_unpredictable(std::span<const std::int64_t> a,
                                   std::span<const std::uint64_t> b,
                                   std::int64_t thresh);
ArgMax argmax_biased(std::span<const std::int64_t> a);
CheckedResult checked_accumulate(std::span<const std::int64_t> values, std::int64_t max_abs);
void unpack_q4_blocks(std::span<const Q4Block> blocks, std::span<float> out);
DualDotResult dual_dot_energy(std::span<const float> x, std::span<const float> y);
}  // namespace baseline

}  // namespace w50
