// Week 33: a small interpreter for expressions over rows. It is the given
// program of task 7 (you do not need to change it). A database or a rule engine
// has such a loop inside: for each row, it executes the operations of a small
// program.
//
// The build compiles the interpreter several times, with different options, into
// different namespaces (see CMakeLists.txt):
//   vm_plain    -O3
//   vm_lto      -O3 with link-time optimization
//   vm_pgo      -O3 with the profile of your training run (task 7)
//   vm_lto_pgo  link-time optimization and the profile
//   vm_count    -O3 with counters of the executed operations (for the tests)
// The last four exist only where the build can make them (W33_HAS_BUILDS: GCC
// and the release preset; vm_count: always).
#pragma once
#include <array>
#include <cstdint>
#include <span>

namespace w33 {

using Value = std::int64_t;
using Row = std::array<Value, 4>;  // the columns a, b, c and d of one row

// The operations. The machine has 8 registers.
enum class Op : std::uint8_t {
    col,   // r[dst] = the column a of the row
    imm,   // r[dst] = imm
    add,   // r[dst] = r[a] + r[b], and so on. The arithmetic saturates: a result
    sub,   //   that does not fit stays at the limit.
    mul,
    div,   // a division by 0 gives 0
    mod,
    band,  // bits: and, or, xor
    bor,
    bxor,
    shl,   // shifts. A count of 64 or more gives 0 (or the sign).
    shr,
    lt,    // comparisons give 1 or 0
    le,
    eq,
    ne,
    min,
    max,
    abs,   // r[dst] = |r[a]|
    neg,   // r[dst] = -r[a]
    mix,   // a hash of r[a] and r[b]
    jz,    // if r[a] is 0, continue at the operation with the index imm
    jmp,   // continue at the operation with the index imm
    halt,  // the result of the row is r[0]
};
inline constexpr int op_count = 24;

struct Instr {
    Op op;
    std::uint8_t dst, a, b;
    std::int32_t imm;
};

// Runs the program one time for each row, and returns the sum of the results
// (modulo 2^64). The program must be valid (workload.hpp: valid()).
using RunFn = Value (*)(std::span<const Instr> code, std::span<const Row> rows);

namespace vm_plain {
Value run(std::span<const Instr> code, std::span<const Row> rows);
}
namespace vm_lto {
Value run(std::span<const Instr> code, std::span<const Row> rows);
}
namespace vm_pgo {
Value run(std::span<const Instr> code, std::span<const Row> rows);
}
namespace vm_lto_pgo {
Value run(std::span<const Instr> code, std::span<const Row> rows);
}
namespace vm_count {
Value run(std::span<const Instr> code, std::span<const Row> rows);
// What run() of this namespace executed since the start of the program.
struct Counts {
    std::array<std::uint64_t, op_count> ops{};  // the executions of each operation
    std::uint64_t rare = 0;                     // the rare paths: a saturated result, a division by 0, a large shift
};
extern Counts counts;
}  // namespace vm_count

// What train() of task 7 gets: the interpreter that the build trains.
struct Trainer {
    virtual ~Trainer() = default;
    // Runs the program one time for each row. Throws std::invalid_argument if
    // the program is not valid.
    virtual Value run(std::span<const Instr> code, std::span<const Row> rows) = 0;
};

}  // namespace w33
