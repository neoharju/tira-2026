#include "exact.hpp"

#include <atomic>
#include <cstdlib>
#include <string>

namespace w37 {

namespace {
std::atomic<std::uint64_t> calls{0};
}

double exact_double(std::string_view text) {
    calls.fetch_add(1, std::memory_order_relaxed);
    return std::strtod(std::string(text).c_str(), nullptr);  // strtod needs a zero byte after the text
}

std::uint64_t exact_calls() { return calls.load(std::memory_order_relaxed); }

}  // namespace w37
