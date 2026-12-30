#include "exact.hpp"

#include <atomic>
#include <charconv>
#include <cstdint>
#include <limits>

namespace w37 {

namespace {
std::atomic<std::uint64_t> calls{0};
}

double exact_double(std::string_view text) {
    calls.fetch_add(1, std::memory_order_relaxed);
    double value = 0.0;
    const auto r = std::from_chars(text.data(), text.data() + text.size(), value);
    if (r.ec == std::errc::result_out_of_range) {
        const bool neg = !text.empty() && text.front() == '-';
        std::size_t i = neg ? 1 : 0;
        bool seen_dot = false;
        bool seen_nz = false;
        std::int64_t mag = -1;
        for (; i < text.size() && text[i] != 'e' && text[i] != 'E'; ++i) {
            if (text[i] == '.') {
                seen_dot = true;
                continue;
            }
            if (!seen_nz) {
                if (text[i] != '0') {
                    seen_nz = true;
                    if (!seen_dot) mag = 0;
                } else if (seen_dot) {
                    --mag;
                }
            } else if (!seen_dot) {
                ++mag;
            }
        }
        std::int64_t exp = 0;
        if (i < text.size()) {
            ++i;
            const bool exp_neg = (i < text.size() && text[i] == '-');
            if (i < text.size() && (text[i] == '+' || text[i] == '-')) ++i;
            for (; i < text.size(); ++i) {
                if (exp < 1'000'000'000) exp = exp * 10 + (text[i] - '0');
            }
            if (exp_neg) exp = -exp;
        }
        const double magnitude = (seen_nz && mag + exp > 0) ? std::numeric_limits<double>::infinity() : 0.0;
        return neg ? -magnitude : magnitude;
    }
    return value;
}

std::uint64_t exact_calls() { return calls.load(std::memory_order_relaxed); }

}  // namespace w37
