// Task 5: Full GotoBLAS / BLIS 5-loop cache-blocked SGEMM (single- and multi-threaded).
// Cache blocking tuned for 32 KiB L1d, 256 KiB L2, 16 MiB L3:
//   MR = 6, NR = 16
//   KC = 256  -> Bp micro-panel (256 x 16 x 4B = 16 KiB) stays resident in L1d
//   MC = 96   -> Ap macro-panel (96 x 256 x 4B = 96 KiB) stays resident in L2
//   NC = 2048 -> Bp macro-panel (256 x 2048 x 4B = 2 MiB) stays resident in L3
#include <omp.h>

#include <algorithm>
#include <cstddef>
#include <cstring>
#include <vector>

#include "tasks.hpp"

namespace w51 {

namespace {
constexpr std::size_t kMR = 6;
constexpr std::size_t kNR = 16;
constexpr std::size_t kMC = 96;
constexpr std::size_t kKC = 256;
constexpr std::size_t kNC = 2048;

inline std::size_t round_up(std::size_t x, std::size_t align) noexcept {
    return (x + align - 1) / align * align;
}

void macro_kernel(std::size_t mc, std::size_t nc, std::size_t kc,
                  const float* Ap, const float* Bp,
                  float* C, std::size_t ldc, bool accumulate) {
    alignas(32) float edge_buf[kMR * kNR];

    // Loop 2: jr over NR-column strips of Bp (stays hot in L1d across all ir).
    for (std::size_t jr = 0; jr < nc; jr += kNR) {
        const std::size_t nr = std::min(kNR, nc - jr);
        const float* bp_strip = Bp + (jr / kNR) * (kc * kNR);

        // Loop 1: ir over MR-row strips of Ap (streamed from L2).
        for (std::size_t ir = 0; ir < mc; ir += kMR) {
            const std::size_t mr = std::min(kMR, mc - ir);
            const float* ap_strip = Ap + (ir / kMR) * (kMR * kc);
            const float* ap_next = (ir + kMR < mc) ? (ap_strip + kMR * kc) : nullptr;
            float* c_tile = C + ir * ldc + jr;

            if (mr == kMR && nr == kNR) {
                ukernel_avx2_6x16_prefetch(kc, ap_strip, bp_strip, c_tile, ldc, accumulate, ap_next);
            } else {
                if (accumulate) {
                    for (std::size_t r = 0; r < mr; ++r) {
                        std::memcpy(edge_buf + r * kNR, c_tile + r * ldc, nr * sizeof(float));
                    }
                }
                ukernel_avx2_6x16_prefetch(kc, ap_strip, bp_strip, edge_buf, kNR, accumulate, ap_next);
                for (std::size_t r = 0; r < mr; ++r) {
                    std::memcpy(c_tile + r * ldc, edge_buf + r * kNR, nr * sizeof(float));
                }
            }
        }
    }
}
}  // namespace

void sgemm_blis_st(std::size_t M, std::size_t N, std::size_t K,
                   const float* A, const float* B, float* C) {
    if (M == 0 || N == 0) return;
    if (K == 0) {
        std::fill_n(C, M * N, 0.0f);
        return;
    }

    const std::size_t max_nc = round_up(std::min(N, kNC), kNR);
    const std::size_t max_mc = round_up(std::min(M, kMC), kMR);
    const std::size_t max_kc = std::min(K, kKC);

    std::vector<float> Bp(max_kc * max_nc);
    std::vector<float> Ap(max_mc * max_kc);

    // Loop 5: jc across N (L3 blocking for B)
    for (std::size_t jc = 0; jc < N; jc += kNC) {
        const std::size_t nc = std::min(kNC, N - jc);
        // Loop 4: pc across K (L2/L1 blocking for A and B)
        for (std::size_t pc = 0; pc < K; pc += kKC) {
            const std::size_t kc = std::min(kKC, K - pc);
            const bool acc = (pc > 0);
            pack_b_nr16(B + pc * N + jc, N, Bp.data(), kc, nc);

            // Loop 3: ic across M (L2 blocking for A)
            for (std::size_t ic = 0; ic < M; ic += kMC) {
                const std::size_t mc = std::min(kMC, M - ic);
                pack_a_mr6(A + ic * K + pc, K, Ap.data(), mc, kc);
                macro_kernel(mc, nc, kc, Ap.data(), Bp.data(), C + ic * N + jc, N, acc);
            }
        }
    }
}

void sgemm_blis_mt(std::size_t M, std::size_t N, std::size_t K,
                   const float* A, const float* B, float* C) {
    if (M == 0 || N == 0) return;
    if (K == 0) {
        std::fill_n(C, M * N, 0.0f);
        return;
    }

    // Small matrices stay single-threaded to avoid OpenMP barrier overhead.
    if (M * N * K < 128ULL * 128ULL * 128ULL) {
        sgemm_blis_st(M, N, K, A, B, C);
        return;
    }

    const std::size_t max_nc = round_up(std::min(N, kNC), kNR);
    const std::size_t max_mc = round_up(std::min(M, kMC), kMR);
    const std::size_t max_kc = std::min(K, kKC);

    std::vector<float> Bp(max_kc * max_nc);

    // Loop 5 & 4: share L3-resident Bp across threads; parallelize packing of Bp
    // and Loop 3 (ic) so each thread owns a private L2-resident Ap buffer.
    for (std::size_t jc = 0; jc < N; jc += kNC) {
        const std::size_t nc = std::min(kNC, N - jc);
        for (std::size_t pc = 0; pc < K; pc += kKC) {
            const std::size_t kc = std::min(kKC, K - pc);
            const bool acc = (pc > 0);

            const std::size_t n_strips = (nc + kNR - 1) / kNR;
            #pragma omp parallel
            {
                // Cooperative parallel pack of B strips into shared L3 buffer Bp.
                #pragma omp for schedule(static)
                for (std::size_t s = 0; s < n_strips; ++s) {
                    const std::size_t j = s * kNR;
                    const std::size_t nr = std::min(kNR, nc - j);
                    pack_b_nr16(B + pc * N + jc + j, N, Bp.data() + s * (kc * kNR), kc, nr);
                }

                // Private L2-resident Ap buffer per thread.
                std::vector<float> Ap_local(max_mc * kc);
                const std::size_t m_blocks = (M + kMC - 1) / kMC;
                #pragma omp for schedule(static)
                for (std::size_t mb = 0; mb < m_blocks; ++mb) {
                    const std::size_t ic = mb * kMC;
                    const std::size_t mc = std::min(kMC, M - ic);
                    pack_a_mr6(A + ic * K + pc, K, Ap_local.data(), mc, kc);
                    macro_kernel(mc, nc, kc, Ap_local.data(), Bp.data(), C + ic * N + jc, N, acc);
                }
            }
        }
    }
}

}  // namespace w51
