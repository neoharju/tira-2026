// Week 37: the slow and exact way from a decimal number to a double. This file is
// given (you do not need to change it). Task 5 calls it for the few numbers that
// need it.
#pragma once
#include <cstdint>
#include <string_view>

namespace w37 {

// The double that is nearest to the number in `text`, for any number of digits.
// The text must be a correct number: the function does not look for errors. It
// uses locale-independent std::from_chars as the exact fallback.
[[nodiscard]] double exact_double(std::string_view text);

// How often this program has called exact_double.
[[nodiscard]] std::uint64_t exact_calls();

}  // namespace w37
