#include "table.hpp"

namespace w36 {

Sales make_sales(std::size_t rows, std::uint64_t seed) {
    Random rng(seed);
    Sales t;
    t.day.resize(rows);
    t.quantity.resize(rows);
    t.price.resize(rows);
    t.discount.resize(rows);
    for (std::size_t i = 0; i < rows; ++i) {
        const std::uint64_t r = rng(), s = rng();
        t.day[i] = static_cast<std::int32_t>(r % 2556);
        t.quantity[i] = static_cast<std::int32_t>((r >> 32) % 50) + 1;
        t.price[i] = 100 + static_cast<std::int32_t>(s % 99'900);
        t.discount[i] = static_cast<std::int32_t>((s >> 32) % 11);
    }
    return t;
}

}  // namespace w36
