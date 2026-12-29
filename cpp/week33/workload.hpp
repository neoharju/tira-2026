// Week 33: programs and rows for the interpreter of task 7. This file is given
// (you do not need to change it).
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

#include "vm.hpp"

namespace w33 {

// The two kinds of work.
//
// production: what the interpreter does all day. A program has 16 to 48
//   operations. Most of them read a column or a constant, add, subtract,
//   multiply, compare, or jump forward over a few operations. Divisions, shifts
//   and hashes are rare. The rows hold numbers from 1 to 1000, so the rare paths
//   of the operations (a saturated result, a division by 0, a large shift)
//   almost never run. Each program runs on thousands of rows.
//
// selftest: what the unit tests of the interpreter do. Each operation occurs
//   about as often as each other one, and the rows hold zeros, -1, the limits of
//   a 64-bit number and random bits, so that the rare paths run often.
enum class Mix { production, selftest };

// A random valid program of `length` operations of the mix, and a halt at the end.
[[nodiscard]] std::vector<Instr> make_program(Mix mix, std::size_t length, std::uint64_t seed);

// `count` random rows of the mix.
[[nodiscard]] std::vector<Row> make_rows(Mix mix, std::size_t count, std::uint64_t seed);

// True if run() can execute the program: each operation and each register
// exists, each column is below 4, each jump goes forward to an operation of the
// program, and the last operation is halt.
[[nodiscard]] bool valid(std::span<const Instr> code);

}  // namespace w33
