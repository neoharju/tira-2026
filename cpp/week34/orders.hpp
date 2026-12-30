// Week 34: the orders of tasks 6 and 8, in two layouts. This file is given
// (you do not need to change it).
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <vector>

namespace w34 {

// One order as a struct: 32 bytes. An array of these structs is the layout
// "array of structs" (AoS). A query that uses three of the fields must load all
// 32 bytes of each order.
struct Order {
    std::int32_t day;       // the day of the order: 0 ... 364
    std::int32_t quantity;  // 1 ... 50
    std::int32_t amount;    // the price of the order in cents: 0 ... 99,999
    std::int32_t customer;
    std::int64_t id;
    std::int64_t address;
};
static_assert(sizeof(Order) == 32);

// The three fields of the queries as a struct of arrays (SoA): each field is an
// array of its own, a column. The three vectors have the same size.
struct Columns {
    std::vector<std::int32_t> day, quantity, amount;
    friend bool operator==(const Columns&, const Columns&) = default;
};

// `count` random orders.
[[nodiscard]] std::vector<Order> make_orders(std::size_t count, std::uint64_t seed);

}  // namespace w34
