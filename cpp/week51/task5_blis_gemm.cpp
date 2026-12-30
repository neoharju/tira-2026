// Task 5: Full GotoBLAS / BLIS 5-loop cache-blocked SGEMM (single- and multi-threaded).
// Cache blocking tuned for 32 KiB L1d, 256 KiB L2, 16 MiB L3:
//   MR = 6, NR = 16
//   KC = 256  -> Bp micro-panel (256 x 16 x 4B = 16 KiB) stays resident in L1d
//   MC = 96   -> Ap macro-panel (96 x 256 x 4B = 96 KiB) stays resident in L2
//   NC = 2048 -> Bp macro-panel (256 x 2048 x 4B = 2 MiB) stays resident in L3
//
// Multi-threading architecture (matching OpenBLAS / BLIS / MKL):
//   1. Single `#pragma omp parallel` region hoisted OUTSIDE the jc/pc loops
//      (eliminating repeated thread-team fork/join and barrier churn).
//   2. Physical-core cap (`min(omp_get_max_threads(), physical_cores)`): peak
//      AVX2 FMA microkernels saturate both FMA ports per physical core, so 2x
//      SMT hyperthreads only halve L1d/L2 per thread and trigger libgomp spin-
//      barrier stalls without adding FMA throughput.
//   3. Thread-private reusable L2-resident Ap buffer (zero per-pc heap alloc).
//   4. 2D (ic, jr) work partitioning aligned to MR=6 rows and NR=16 (64B) cols
//      so every physical core stays balanced with zero false sharing on C.
#include <omp.h>

#include <algorithm>
#include <cstddef>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <set>
#include <string>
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

int detect_physical_cores() noexcept {
    static const int cached = []() -> int {
        std::set<std::string> unique_cores;
        std::error_code ec;
        const std::filesystem::path cpu_root{"/sys/devices/system/cpu"};
        if (std::filesystem::exists(cpu_root, ec)) {
            for (const auto& entry : std::filesystem::directory_iterator(cpu_root, ec)) {
                const auto name = entry.path().filename().string();
                if (name.size() > 3 && name.starts_with("cpu") &&
                    std::isdigit(static_cast<unsigned char>(name[3]))) {
                    std::ifstream f(entry.path() / "topology/thread_siblings_list");
                    std::string line;
                    if (std::getline(f, line) && !line.empty()) {
                        unique_cores.insert(line);
                    }
                }
            }
        }
        if (!unique_cores.empty()) {
            return static_cast<int>(unique_cores.size());
        }
        return std::max(1, omp_get_num_procs());
    }();
    return cached;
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

    thread_local std::vector<float> Bp;
    thread_local std::vector<float> Ap;
    if (Bp.size() < max_kc * max_nc) Bp.resize(max_kc * max_nc);
    if (Ap.size() < max_mc * max_kc) Ap.resize(max_mc * max_kc);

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

    const int n_threads = std::min(omp_get_max_threads(), detect_physical_cores());
    if (n_threads <= 1 || M * N * K < 96ULL * 96ULL * 96ULL) {
        sgemm_blis_st(M, N, K, A, B, C);
        return;
    }

    const std::size_t max_nc = round_up(std::min(N, kNC), kNR);
    const std::size_t max_mc = round_up(std::min(M, kMC), kMR);
    const std::size_t max_kc = std::min(K, kKC);

    // Reusable shared L3-resident Bp buffer (sized once per calling thread).
    static thread_local std::vector<float> Bp;
    if (Bp.size() < max_kc * max_nc) Bp.resize(max_kc * max_nc);
    float* const Bp_ptr = Bp.data();

    // Choose balanced 2D thread grid (nt_m x nt_n = n_threads):
    // Prefer row partitioning (zero duplicate Ap packing), falling back to 2D
    // when M has fewer than 6*n_threads*2 rows so every core stays saturated.
    const std::size_t total_m_strips = (M + kMR - 1) / kMR;
    int nt_n = 1;
    if (total_m_strips < static_cast<std::size_t>(n_threads) * 4 && (n_threads % 2) == 0 && N >= 2 * kNR) {
        nt_n = 2;
    }
    const int nt_m = n_threads / nt_n;

    // Single OpenMP parallel team hoisted OUTSIDE jc and pc loops!
    #pragma omp parallel num_threads(n_threads)
    {
        const int tid = omp_get_thread_num();
        const int tm = tid / nt_n;
        const int tn = tid % nt_n;

        // Private L2-resident Ap buffer per worker thread, allocated ONCE.
        thread_local std::vector<float> Ap_local;
        if (Ap_local.size() < max_mc * max_kc) Ap_local.resize(max_mc * max_kc);
        float* const Ap_ptr = Ap_local.data();

        // Partition M rows into disjoint MR-aligned ranges owned by each row-group tm.
        const std::size_t s0 = (total_m_strips * static_cast<std::size_t>(tm)) / static_cast<std::size_t>(nt_m);
        const std::size_t s1 = (total_m_strips * static_cast<std::size_t>(tm + 1)) / static_cast<std::size_t>(nt_m);
        const std::size_t m_begin = std::min(M, s0 * kMR);
        const std::size_t m_end = std::min(M, s1 * kMR);

        for (std::size_t jc = 0; jc < N; jc += kNC) {
            const std::size_t nc = std::min(kNC, N - jc);
            const std::size_t n_strips = (nc + kNR - 1) / kNR;

            // Partition nc column strips into disjoint 64B-aligned NR ranges for tn.
            const std::size_t j_s0 = (n_strips * static_cast<std::size_t>(tn)) / static_cast<std::size_t>(nt_n);
            const std::size_t j_s1 = (n_strips * static_cast<std::size_t>(tn + 1)) / static_cast<std::size_t>(nt_n);
            const std::size_t j_off = std::min(nc, j_s0 * kNR);
            const std::size_t j_end = std::min(nc, j_s1 * kNR);
            const std::size_t nc_local = j_end - j_off;

            for (std::size_t pc = 0; pc < K; pc += kKC) {
                const std::size_t kc = std::min(kKC, K - pc);
                const bool acc = (pc > 0);

                // Cooperative parallel pack of B strips into shared L3 buffer Bp.
                #pragma omp for schedule(static)
                for (std::size_t s = 0; s < n_strips; ++s) {
                    const std::size_t j = s * kNR;
                    const std::size_t nr = std::min(kNR, nc - j);
                    pack_b_nr16(B + pc * N + jc + j, N, Bp_ptr + s * (kc * kNR), kc, nr);
                }
                // Implicit barrier after omp for guarantees Bp is ready for all threads.

                if (nc_local > 0) {
                    const float* const Bp_local = Bp_ptr + j_s0 * (kc * kNR);
                    for (std::size_t ic = m_begin; ic < m_end; ic += kMC) {
                        const std::size_t mc = std::min(kMC, m_end - ic);
                        pack_a_mr6(A + ic * K + pc, K, Ap_ptr, mc, kc);
                        macro_kernel(mc, nc_local, kc, Ap_ptr, Bp_local,
                                     C + ic * N + jc + j_off, N, acc);
                    }
                }

                // Wait for all threads to finish reading Bp before overwriting in next pc/jc.
                #pragma omp barrier
            }
        }
    }
}

}  // namespace w51
