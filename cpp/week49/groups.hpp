// A place for the code that divides a circuit into groups of gates. Task 4 needs it on the CPU, and task 5 on the GPU, so this header can't
// have intrinsics or kernels.
#pragma once
#include <bit>
#include <cstdint>
#include <vector>

#include "state.hpp"

namespace w49 {}  // namespace w49
