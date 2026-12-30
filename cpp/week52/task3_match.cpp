// Task 3: C++ wrapper around the branchless Intel-syntax .S top-of-book matcher.
#include "tasks.hpp"

extern "C" void w52_match_orders_asm(w52::TopOfBook* book, const w52::OrderEvent* events,
                                     std::size_t count) noexcept;

namespace w52 {

void match_orders(TopOfBook& book, std::span<const OrderEvent> events) {
    if (events.empty()) return;
    w52_match_orders_asm(&book, events.data(), events.size());
}

}  // namespace w52
