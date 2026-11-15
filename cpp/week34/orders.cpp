#include "orders.hpp"

namespace w34 {

std::vector<Order> make_orders(std::size_t count, std::uint64_t seed) {
    std::uint64_t s = seed * 0x9E3779B97F4A7C15ULL + 0x632BE59BD9B4E019ULL;
    const auto next = [&] {  // xorshift64*: fast enough for millions of orders
        s ^= s >> 12;
        s ^= s << 25;
        s ^= s >> 27;
        return s * 0x2545F4914F6CDD1DULL;
    };

    std::vector<Order> orders(count);
    for (std::size_t i = 0; i < count; ++i) {
        const std::uint64_t r = next();
        orders[i] = {.day = static_cast<std::int32_t>(r % 365),
                     .quantity = static_cast<std::int32_t>((r >> 16) % 50) + 1,
                     .amount = static_cast<std::int32_t>((r >> 32) % 100'000),
                     .customer = static_cast<std::int32_t>((r >> 8) % 10'000),
                     .id = static_cast<std::int64_t>(i),
                     .address = static_cast<std::int64_t>(next() >> 1)};
    }
    return orders;
}

}  // namespace w34
