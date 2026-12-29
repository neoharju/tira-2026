// The communicators of NCCL for a list of GPUs. NCCL is a library of its own: cpp/README.md says how to install it.
#pragma once
#include <vector>

#include "gpus.hpp"
#ifdef TIRA_NCCL
#include <nccl.h>
#else
using ncclComm_t = struct ncclComm*;  // this computer has no NCCL, so only the simple version of task 6 works
#endif

namespace w48 {

// communicators[g] belongs to GPU g of the list. NCCL needs a few tenths of a second to look at the computer and to make them, so a
// program should do this once, at the beginning.
class Communicators {
public:
    explicit Communicators(Gpus& gpus);
    ~Communicators();
    Communicators(const Communicators&) = delete;
    Communicators& operator=(const Communicators&) = delete;

    [[nodiscard]] ncclComm_t operator[](int g) const { return list_[static_cast<std::size_t>(g)]; }

    // Does this computer have NCCL?
    [[nodiscard]] static bool available();

private:
    std::vector<ncclComm_t> list_;
};

#ifdef TIRA_NCCL
// Throws an exception if a call of NCCL has failed.
void check(ncclResult_t result);
#endif

}  // namespace w48
