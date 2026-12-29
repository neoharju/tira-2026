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
            // Musser (1997): a permutation of 0 ... m - 1 for m = 4j (even k = m / 2),
            // plus the trailing elements m ... n - 1 so every n produces a permutation of 0 ... n - 1.
            const std::size_t m = n & ~std::size_t{3};
            const std::size_t k = m / 2;
            for (std::size_t i = 0; i < k; i += 2) {
                v[i] = static_cast<std::int32_t>(i);
                v[i + 1] = static_cast<std::int32_t>(k + i);
            }
            for (std::size_t i = 0; i < k; ++i) v[k + i] = static_cast<std::int32_t>(2 * i + 1);
            for (std::size_t i = m; i < n; ++i) v[i] = static_cast<std::int32_t>(i);
            break;
        }
    }
    return v;
}

}  // namespace w35
