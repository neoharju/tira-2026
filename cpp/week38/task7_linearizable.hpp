// Task 7: was that history possible? Now this calls the search of Wing and Gong
// (baseline.hpp). It is correct, but it can look at the same situation again and
// again: the number of its steps can grow exponentially with the history.
#pragma once
#include "baseline.hpp"
#include "history.hpp"

namespace w38 {

// True if the history is linearizable: there is one order of all its operations
// so that
//   1. an operation that was done before another one was called comes before it, and
//   2. each operation has the result that the object gives if one thread makes the
//      operations in this order.
// At most 8 threads. A history of 10,000 operations of 4 threads must not be a
// problem, whether the answer is true or false.
template <class Spec>
bool is_linearizable(const Spec& spec, const History<typename Spec::Operation>& history) {
    return baseline::search(spec, history);
}

}  // namespace w38
