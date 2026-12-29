#include "communicators.hpp"

#include <cstdlib>
#include <stdexcept>

namespace w48 {

#ifdef TIRA_NCCL

void check(ncclResult_t result) {
    if (result != ncclSuccess) throw std::runtime_error(ncclGetErrorString(result));
}

bool Communicators::available() { return true; }

Communicators::Communicators(Gpus& gpus) : list_(static_cast<std::size_t>(gpus.size())) {
    // Each place of the list has its own rank in NCCL. Two ranks on the same GPU are only allowed with this variable (since NCCL 2.30), and
    // then both of their kernels have to fit on the GPU at the same time. This is why we give them fewer blocks (NCCL calls them CTAs).
    setenv("NCCL_MULTI_RANK_GPU_ENABLE", "1", 0);
    ncclConfig_t config = NCCL_CONFIG_INITIALIZER;
    if (gpus.different() < gpus.size()) config.maxCTAs = 2;

    ncclUniqueId id;
    check(ncclGetUniqueId(&id));
    struct Cleanup {
        std::vector<ncclComm_t>& list;
        bool in_group = false;
        bool committed = false;
        ~Cleanup() {
            if (in_group) ncclGroupEnd();
            if (!committed)
                for (ncclComm_t communicator : list)
                    if (communicator) ncclCommDestroy(communicator);
        }
    } cleanup{list_};
    check(ncclGroupStart());
    cleanup.in_group = true;
    for (int g = 0; g < gpus.size(); ++g) {
        if (cudaSetDevice(gpus[g].stream.device().get()) != cudaSuccess) throw std::runtime_error("cudaSetDevice");
        check(ncclCommInitRankConfig(&list_[static_cast<std::size_t>(g)], gpus.size(), id, g, &config));
    }
    cleanup.in_group = false;
    check(ncclGroupEnd());  // here, the ranks wait for each other
    cleanup.committed = true;
}

Communicators::~Communicators() {
    for (ncclComm_t communicator : list_)
        if (communicator) ncclCommDestroy(communicator);
}

#else

bool Communicators::available() { return false; }
Communicators::Communicators(Gpus& gpus) : list_(static_cast<std::size_t>(gpus.size())) {}
Communicators::~Communicators() = default;

#endif

}  // namespace w48
