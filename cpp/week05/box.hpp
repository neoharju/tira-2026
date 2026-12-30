// The box with nuts and bolts for task 6. You don't have to change anything here.
#pragma once
#include <utility>
#include <vector>

namespace w05 {

class Box {
public:
    Box(std::vector<int> nut_sizes, std::vector<int> bolt_sizes)
        : nut_sizes_(std::move(nut_sizes)), bolt_sizes_(std::move(bolt_sizes)) {}

    // The number of nuts, which is also the number of bolts. They're numbered from 0.
    [[nodiscard]] int size() const { return static_cast<int>(nut_sizes_.size()); }

    // Tries a nut on a bolt. The result is -1 if the nut is too small, 1 if it's too large,
    // and 0 if it fits.
    [[nodiscard]] int try_nut(int nut, int bolt) {
        attempts_ += 1;
        int a = nut_sizes_.at(static_cast<std::size_t>(nut));
        int b = bolt_sizes_.at(static_cast<std::size_t>(bolt));
        return a < b ? -1 : a > b ? 1 : 0;
    }

    // How many times try_nut has been called.
    [[nodiscard]] long long attempts() const { return attempts_; }

private:
    std::vector<int> nut_sizes_;
    std::vector<int> bolt_sizes_;
    long long attempts_ = 0;
};

}  // namespace w05
