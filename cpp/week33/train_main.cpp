// The training run of a profile-guided build: this program runs train() of
// task 7 on the interpreter that was compiled with counters
// (-fprofile-generate). When the program ends, it writes the counts to the
// profile. The build starts it (see CMakeLists.txt).
#include <stdexcept>

#include "tasks.hpp"
#include "workload.hpp"

#ifndef W33_VM
#error "the build sets W33_VM to the namespace of the interpreter that it trains"
#endif

namespace {
struct TrainedVm final : w33::Trainer {
    w33::Value run(std::span<const w33::Instr> code, std::span<const w33::Row> rows) override {
        if (!w33::valid(code)) throw std::invalid_argument("train: the program is not valid");
        return w33::W33_VM::run(code, rows);
    }
};
}  // namespace

int main() {
    TrainedVm vm;
    w33::train(vm);
}
