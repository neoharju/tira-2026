// Task 7: the training run of the profile-guided builds. Now the run is the
// unit tests of the interpreter: each operation, with the rare cases. A
// profile of that run tells the compiler the wrong things about production.
// Make the run look like production (workload.hpp).
#include "tasks.hpp"
#include "workload.hpp"

namespace w33 {

void train(Trainer& trainer) {
    const std::vector<Row> rows = make_rows(Mix::selftest, 256, 1);
    for (std::uint64_t seed = 0; seed < 200; ++seed) trainer.run(make_program(Mix::selftest, 32, seed), rows);
}

}  // namespace w33
