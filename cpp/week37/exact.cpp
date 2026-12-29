#include "exact.hpp"

#include <atomic>
#include <charconv>

namespace w37 {

namespace {
std::atomic<std::uint64_t> calls{0};
}

double exact_double(std::string_view text) {
    calls.fetch_add(1, std::memory_order_relaxed);
    double value = 0.0;
    std::from_chars(text.data(), text.data() + text.size(), value);
    return value;
}

std::uint64_t exact_calls() { return calls.load(std::memory_order_relaxed); }

}  // namespace w37
