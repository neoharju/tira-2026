// Week 40: numbers with a Zipf distribution: number i comes with a probability
// that is proportional to 1 / (i + 1). So a few numbers get most of the
// requests, as the popular pages, products and videos of a real service.
#pragma once
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <stdexcept>
#include <vector>

#include "load.hpp"

namespace w40 {

class Zipf {
public:
    explicit Zipf(std::size_t n) : sum_(n) {
        if (n == 0) throw std::invalid_argument("Zipf requires n >= 1");
        double sum = 0;
        for (std::size_t i = 0; i < n; ++i) sum_[i] = sum += 1.0 / static_cast<double>(i + 1);
    }
    [[nodiscard]] std::uint64_t operator()(Random& random) const {
        return static_cast<std::uint64_t>(std::ranges::upper_bound(sum_, random.unit() * sum_.back()) - sum_.begin());
    }

private:
    std::vector<double> sum_;  // sum_[i]: the sum of the weights of 0 ... i
};

}  // namespace w40
