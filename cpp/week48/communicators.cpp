#include "communicators.hpp"

#include <cstdlib>
#include <cuda_runtime.h>
#include <stdexcept>

namespace w48 {

#ifdef TIRA_NCCL

namespace {

// Two ranks on the same GPU are allowed since NCCL 2.30 when this variable is set.
// Set before main() while the process is single-threaded (POSIX setenv is not thread-safe).
[[maybe_unused]] const int multi_rank = setenv("NCCL_MULTI_RANK_GPU_ENABLE", "1", 0);

struct DeviceGuard {
    int saved = -1;
    DeviceGuard() {
        if (cudaGetDevice(&saved) != cudaSuccess) saved = -1;
    }
    ~DeviceGuard() {
        if (saved >= 0) cudaSetDevice(saved);
    }
    DeviceGuard(const DeviceGuard&) = delete;
    DeviceGuard& operator=(const DeviceGuard&) = delete;
};

}  // namespace

void check(ncclResult_t result) {
    if (result != ncclSuccess) throw std::runtime_error(ncclGetErrorString(result));
}

bool Communicators::available() { return true; }

Communicators::Communicators(Gpus& gpus) : list_(static_cast<std::size_t>(gpus.size())) {
    // When multiple ranks share a physical GPU, their kernels must fit concurrently, so cap CTAs per rank.
    ncclConfig_t config = NCCL_CONFIG_INITIALIZER;
    if (gpus.different() < gpus.size()) config.maxCTAs = 2;

    DeviceGuard restore_device;
    // Validate every device before opening an NCCL group so a bad device ID cannot throw mid-group
    // and leak ncclGroupDepth or leave dangling &list_[g] pointers in NCCL's thread-local queue.
    for (int g = 0; g < gpus.size(); ++g) {
        if (cudaSetDevice(gpus[g].stream.device().get()) != cudaSuccess) throw std::runtime_error("cudaSetDevice");
    }
    ncclUniqueId id;
    check(ncclGetUniqueId(&id));
    struct Cleanup {
        std::vector<ncclComm_t>& list;
        bool committed = false;
        ~Cleanup() {
            if (!committed)
                for (ncclComm_t& communicator : list)
                    if (communicator) {
                        ncclCommAbort(communicator);
                        communicator = nullptr;
                    }
        }
    } cleanup{list_};
    check(ncclGroupStart());
    ncclResult_t init_err = ncclSuccess;
    for (int g = 0; g < gpus.size(); ++g) {
        if (cudaSetDevice(gpus[g].stream.device().get()) != cudaSuccess) {
            init_err = ncclUnhandledCudaError;
            break;
        }
        const ncclResult_t r = ncclCommInitRankConfig(&list_[static_cast<std::size_t>(g)], gpus.size(), id, g, &config);
        if (r != ncclSuccess) {
            init_err = r;
            break;
        }
    }
    if (init_err != ncclSuccess) {
        // Group was partially populated: do not call blocking ncclGroupEnd() (which would wait forever on missing ranks).
        check(init_err);
    }
    check(ncclGroupEnd());  // here, all ranks are queued and wait for each other
    cleanup.committed = true;
}

Communicators::~Communicators() {
    // Group finalize across all ranks managed by this thread before destroying local handles
    // so multi-rank quiescence cannot serialize or deadlock.
    if (ncclGroupStart() == ncclSuccess) {
        for (ncclComm_t communicator : list_)
            if (communicator) (void)ncclCommFinalize(communicator);
        (void)ncclGroupEnd();
    }
    for (ncclComm_t communicator : list_)
        if (communicator) (void)ncclCommDestroy(communicator);
}

#else

bool Communicators::available() { return false; }
Communicators::Communicators(Gpus& gpus) : list_(static_cast<std::size_t>(gpus.size())) {}
Communicators::~Communicators() = default;

#endif

}  // namespace w48
