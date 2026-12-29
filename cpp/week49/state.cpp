#include "state.hpp"

#include <sys/mman.h>

#include <algorithm>
#include <bit>
#include <cmath>
#include <new>

namespace w49 {

namespace {

constexpr std::size_t large_page = std::size_t{1} << 21;

Amplitude to_amplitude(double re, double im) { return {static_cast<float>(re), static_cast<float>(im)}; }
Amplitude conjugate(Amplitude a) { return {a.re, -a.im}; }

// Memory for n amplitudes. For a large state, we ask for large pages.
std::align_val_t alignment_for(std::size_t n) { return std::align_val_t{n * sizeof(Amplitude) >= large_page ? large_page : 64}; }
Amplitude* make_memory(std::size_t n) {
    const std::size_t bytes = n * sizeof(Amplitude);
    void* memory = ::operator new(bytes, alignment_for(n));
    if (bytes >= large_page) madvise(memory, bytes, MADV_HUGEPAGE);
    return static_cast<Amplitude*>(memory);
}

}  // namespace

Matrix phase(double angle) { return {{1, 0}, {0, 0}, {0, 0}, to_amplitude(std::cos(angle), std::sin(angle))}; }

Matrix rotate_x(double angle) {
    const Amplitude c = to_amplitude(std::cos(angle / 2), 0), s = to_amplitude(0, -std::sin(angle / 2));
    return {c, s, s, c};
}

Matrix inverse(const Matrix& m) { return {conjugate(m.a), conjugate(m.c), conjugate(m.b), conjugate(m.d)}; }
Gate inverse(const Gate& gate) { return {inverse(gate.matrix), gate.target, gate.controls}; }

State::State(int qubits) : size_(std::size_t{1} << qubits), memory_(make_memory(size_), Free{alignment_for(size_)}) {
#pragma omp parallel for schedule(static) if (size_ * sizeof(Amplitude) >= large_page)
    for (std::size_t i = 0; i < size_; ++i) memory_[i] = {i == 0 ? 1.0f : 0.0f, 0};
}

State::State(std::span<const Amplitude> values) : size_(values.size()), memory_(make_memory(size_), Free{alignment_for(size_)}) {
#pragma omp parallel for schedule(static) if (size_ * sizeof(Amplitude) >= large_page)
    for (std::size_t i = 0; i < size_; ++i) memory_[i] = values[i];
}

int qubits_of(std::span<const Amplitude> state) { return state.empty() ? 0 : std::countr_zero(state.size()); }

double total_probability(std::span<const Amplitude> state) {
    double sum = 0;
#pragma omp parallel for schedule(static) reduction(+ : sum) if (state.size() * sizeof(Amplitude) >= large_page)
    for (std::size_t i = 0; i < state.size(); ++i) sum += double{state[i].re} * state[i].re + double{state[i].im} * state[i].im;
    return sum;
}

std::uint64_t measure(std::span<const Amplitude> state, double random) {
    double sum = 0;
    std::uint64_t last = 0;  // the last number with a probability above 0, for the case that the sum stays below `random`
    for (std::size_t i = 0; i < state.size(); ++i) {
        const double p = double{state[i].re} * state[i].re + double{state[i].im} * state[i].im;
        if (p == 0) continue;
        sum += p, last = i;
        if (sum > random) break;
    }
    return last;
}

}  // namespace w49
