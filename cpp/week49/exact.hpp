// The same calculations for the tests, with doubles and without any tricks. For small states, a gate is a full matrix here.
#pragma once
#include <algorithm>
#include <cmath>
#include <complex>
#include <cstdint>
#include <numbers>
#include <span>
#include <vector>

#include "circuits.hpp"
#include "state.hpp"

namespace w49::exact {

using Number = std::complex<double>;
using Vector = std::vector<Number>;

[[nodiscard]] inline Number number(Amplitude a) { return {a.re, a.im}; }

[[nodiscard]] inline Vector vector(std::span<const Amplitude> state) {
    Vector v(state.size());
    std::ranges::transform(state, v.begin(), number);
    return v;
}

// The element of the gate's full matrix in the row i and the column j. The full matrix has 2^n rows and columns.
[[nodiscard]] inline Number element(const Gate& gate, std::uint64_t i, std::uint64_t j) {
    if ((i & gate.controls) != gate.controls) return i == j ? 1 : 0;
    if ((i ^ j) & ~bit(gate.target)) return 0;
    const Amplitude rows[2][2] = {{gate.matrix.a, gate.matrix.b}, {gate.matrix.c, gate.matrix.d}};
    return number(rows[i >> gate.target & 1][j >> gate.target & 1]);
}

// The product of the full matrix and a vector.
[[nodiscard]] inline Vector full_product(const Gate& gate, const Vector& v) {
    Vector result(v.size());
    for (std::size_t i = 0; i < v.size(); ++i)
        for (std::size_t j = 0; j < v.size(); ++j) result[i] += element(gate, i, j) * v[j];
    return result;
}

// The same product for larger states. Each row has at most two elements that aren't 0.
[[nodiscard]] inline Vector product(const Gate& gate, const Vector& v) {
    Vector result(v.size());
#pragma omp parallel for if (v.size() > 4096)
    for (std::size_t i = 0; i < v.size(); ++i) {
        const std::size_t partner = i ^ bit(gate.target);
        result[i] = element(gate, i, i) * v[i] + element(gate, i, partner) * v[partner];
    }
    return result;
}

[[nodiscard]] inline Vector after(Vector v, const Circuit& circuit) {
    for (const Gate& gate : circuit) v = product(gate, v);
    return v;
}

// The length of the difference. It has all rounding errors together, and the vectors themselves have the length 1.
[[nodiscard]] inline double distance(std::span<const Amplitude> got, const Vector& want) {
    double sum = 0;
    for (std::size_t i = 0; i < want.size(); ++i) sum += std::norm(number(got[i]) - want[i]);
    return std::sqrt(sum);
}

// So much of it is allowed after some gates. A float has 24 bits, so one operation has an error of at most 6e-8 of its result.
[[nodiscard]] inline double allowed(std::size_t gates) { return 3e-7 * static_cast<double>(gates + 3); }

}  // namespace w49::exact
