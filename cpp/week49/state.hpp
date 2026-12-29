// Week 49: a state, the gates that change it, and circuits. The tasks for the CPU and the one for the GPU use the same types.
#pragma once
#include <cstddef>
#include <cstdint>
#include <memory>
#include <new>
#include <span>
#include <utility>
#include <vector>

// Marks a function that the CPU and a kernel can call.
#ifdef __CUDACC__
#define W49_BOTH __host__ __device__
#else
#define W49_BOTH
#endif

namespace w49 {

// ---------------------------------------------------------------- Complex numbers

// One element of a state is a complex number, and it's called an amplitude. We don't use std::complex, because its product has an
// additional test for values that aren't numbers, and kernels can't call it.
struct alignas(8) Amplitude {
    float re, im;
    friend bool operator==(const Amplitude&, const Amplitude&) = default;
};
[[nodiscard]] W49_BOTH constexpr Amplitude operator+(Amplitude a, Amplitude b) { return {a.re + b.re, a.im + b.im}; }
[[nodiscard]] W49_BOTH constexpr Amplitude operator-(Amplitude a, Amplitude b) { return {a.re - b.re, a.im - b.im}; }
[[nodiscard]] W49_BOTH constexpr Amplitude operator*(Amplitude a, Amplitude b) { return {a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re}; }

// The square of the absolute value: the probability that a measurement gives the number of this element.
[[nodiscard]] W49_BOTH constexpr float probability(Amplitude a) { return a.re * a.re + a.im * a.im; }

// ---------------------------------------------------------------- Gates

// A matrix with the rows (a, b) and (c, d). It changes the pair (x, y) into (a * x + b * y, c * x + d * y).
struct Matrix {
    Amplitude a, b, c, d;
};

inline constexpr float half_root = 0.70710678f;                                              // 1 / sqrt(2)
inline constexpr Matrix H{{half_root, 0}, {half_root, 0}, {half_root, 0}, {-half_root, 0}};  // (x + y, x - y) / sqrt(2)
inline constexpr Matrix X{{0, 0}, {1, 0}, {1, 0}, {0, 0}};                                   // (y, x)
inline constexpr Matrix Z{{1, 0}, {0, 0}, {0, 0}, {-1, 0}};                                  // (x, -y)
[[nodiscard]] Matrix phase(double angle);     // (x, w * y) with w = cos(angle) + i * sin(angle)
[[nodiscard]] Matrix rotate_x(double angle);  // (c * x - i * s * y, -i * s * x + c * y) with c = cos(angle / 2) and s = sin(angle / 2)
[[nodiscard]] Matrix inverse(const Matrix& m);  // the matrix that takes the change of m back (for the matrices of gates)

// A mask with a 1 in the place of this qubit.
[[nodiscard]] W49_BOTH constexpr std::uint64_t bit(int qubit) { return std::uint64_t{1} << qubit; }

// A gate changes pairs of amplitudes whose numbers differ only in the bit `target`: x is the one with the bit 0, and y the one with the
// bit 1. It changes only the pairs whose numbers have a 1 in all bits of the mask `controls`. With the mask 0, these are all pairs. The
// bit `target` is never in the mask.
struct Gate {
    Matrix matrix;
    int target;
    std::uint64_t controls = 0;
};
[[nodiscard]] Gate inverse(const Gate& gate);

// The gates of a circuit, in the order in which they change the state.
using Circuit = std::vector<Gate>;

// ---------------------------------------------------------------- States

// The memory of a state with n qubits: 2^n amplitudes. It begins at an address that's a multiple of 64. A large state is in pages of 2 MB
// if the system has them, and its pages are divided between the threads like the iterations of an OpenMP loop.
class State {
public:
    explicit State(int qubits);  // the first amplitude is 1, and all others are 0
    explicit State(std::span<const Amplitude> values);
    State(const State& other) : State(std::span<const Amplitude>(other)) {}
    State(State&& other) noexcept : size_(std::exchange(other.size_, 0)), memory_(std::move(other.memory_)) {}
    State& operator=(State other) noexcept {
        std::swap(size_, other.size_);
        std::swap(memory_, other.memory_);
        return *this;
    }

    [[nodiscard]] std::size_t size() const { return size_; }
    [[nodiscard]] Amplitude* data() { return memory_.get(); }
    [[nodiscard]] const Amplitude* data() const { return memory_.get(); }
    [[nodiscard]] Amplitude* begin() { return data(); }
    [[nodiscard]] Amplitude* end() { return data() + size_; }
    [[nodiscard]] const Amplitude* begin() const { return data(); }
    [[nodiscard]] const Amplitude* end() const { return data() + size_; }
    [[nodiscard]] Amplitude& operator[](std::size_t i) { return data()[i]; }
    [[nodiscard]] const Amplitude& operator[](std::size_t i) const { return data()[i]; }

private:
    struct Free {
        std::align_val_t alignment;
        void operator()(Amplitude* p) const { ::operator delete(p, alignment); }
    };
    std::size_t size_;
    std::unique_ptr<Amplitude[], Free> memory_;
};

// The number of qubits of a state.
[[nodiscard]] int qubits_of(std::span<const Amplitude> state);

// The sum of all probabilities. It's 1, except for rounding errors.
[[nodiscard]] double total_probability(std::span<const Amplitude> state);

// Measures all qubits: the result is i with the probability |state[i]|^2. `random` is a random number in [0, 1).
[[nodiscard]] std::uint64_t measure(std::span<const Amplitude> state, double random);

}  // namespace w49
