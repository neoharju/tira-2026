#include "data.hpp"

#include <algorithm>
#include <functional>
#include <utility>

namespace w35 {

std::string_view name(Pattern p) {
    switch (p) {
        case Pattern::random: return "random";
        case Pattern::sorted: return "sorted";
        case Pattern::reversed: return "reversed";
        case Pattern::equal: return "equal";
        case Pattern::few: return "few";
        case Pattern::organ_pipe: return "organ_pipe";
        case Pattern::sawtooth: return "sawtooth";
        case Pattern::almost_sorted: return "almost_sorted";
        case Pattern::median_killer: return "median_killer";
    }
    return "?";
}

std::vector<std::int32_t> make_ints(std::size_t n, Pattern p, std::uint64_t seed) {
    Random rng(seed);
    std::vector<std::int32_t> v(n);
    const auto random_values = [&] {
        for (auto& x : v) x = static_cast<std::int32_t>(static_cast<std::uint32_t>(rng()));
    };
    switch (p) {
        case Pattern::random: random_values(); break;
        case Pattern::sorted:
            random_values();
            std::ranges::sort(v);
            break;
        case Pattern::reversed:
            random_values();
            std::ranges::sort(v, std::greater<>{});
            break;
        case Pattern::equal: std::ranges::fill(v, static_cast<std::int32_t>(static_cast<std::uint32_t>(rng()))); break;
        case Pattern::few: {
            const std::int32_t values[4] = {static_cast<std::int32_t>(rng()), static_cast<std::int32_t>(rng()), 0, -1};
            for (auto& x : v) x = values[rng.below(4)];
            break;
        }
        case Pattern::organ_pipe:
            for (std::size_t i = 0; i < n; ++i) v[i] = static_cast<std::int32_t>(i < n / 2 ? i : n - i);
            break;
        case Pattern::sawtooth:
            for (std::size_t i = 0; i < n; ++i) v[i] = static_cast<std::int32_t>(i % 1000);
            break;
        case Pattern::almost_sorted:
            random_values();
            std::ranges::sort(v);
            for (std::size_t k = 0; k < n / 100; ++k) std::swap(v[rng.below(n)], v[rng.below(n)]);
            break;
        case Pattern::median_killer: {
            // Musser (1997): for n = 2k, positions 1 ... 2k (from 1).
            const std::size_t k = n / 2;
            for (std::size_t i = 1; i <= k; ++i) {
                if (i % 2 == 1) {
                    v[i - 1] = static_cast<std::int32_t>(i);
                    v[i] = static_cast<std::int32_t>(k + i);
                }
                v[k + i - 1] = static_cast<std::int32_t>(2 * i);
            }
            if (n % 2 == 1) v[n - 1] = static_cast<std::int32_t>(n);
            break;
        }
    }
    return v;
}

}  // namespace w35
