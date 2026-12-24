// Task 2: the same gate with AVX2. A register has four amplitudes. In the simple version, each amplitude is calculated alone. Automatic
// vectorization is off for this file.
#include <immintrin.h>

#include "task_helpers.hpp"

namespace w49 {

void apply_simd(std::span<Amplitude> state, const Gate& gate) { baseline::apply(state, gate); }

}  // namespace w49
