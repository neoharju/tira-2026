// Task 8: the scenarios with which the model checker finds bugs. Now there are
// none, so it finds nothing.
#pragma once
#include <vector>

#include "model.hpp"
#include "structures.hpp"

namespace w38 {

// Each function gives the scenarios for one kind of structure. A scenario makes one
// structure with run.share, starts two or three threads, lets each of them make a few
// operations, and checks the results with model::require: in the threads, or in
// run.finally. For every structure in mutants.hpp with a bug, at least one of your
// scenarios must fail. For every correct structure, all of them must pass, and the
// checker must be able to look at all executions: so keep them small.
//
// The structures do only what their interface promises: try_push can say "full"
// and try_pop can say "empty" while another thread is in the middle of its
// operation, and steal can fail because another thread was faster.

// Ring(capacity) with try_push(int) and try_pop(), as SpscRing (task 1): one thread
// puts values in, one other thread takes them out. capacity: 1, 2, 4, ...
template <class Ring>
std::vector<model::Scenario> ring_scenarios() {
    return {};  // TODO
}

// Queue(capacity) with try_push(int) and try_pop(), as MpmcQueue (task 2): any
// thread can call both. capacity: 2, 4, 8, ...
template <class Queue>
std::vector<model::Scenario> queue_scenarios() {
    return {};  // TODO
}

// Deque(capacity) with push(int) and pop() for one owner, and steal() for the other
// threads, as WorkDeque (task 3). capacity: a power of two. Call push at most
// `capacity` times.
template <class Deque>
std::vector<model::Scenario> deque_scenarios() {
    return {};  // TODO
}

// Reclaim(slots, batch) with enter(slot) and retire(slot, node), as Epochs (task 5).
// Use it in a Stack or a Table (structures.hpp), and use batch = 1: then each
// retire() tries to give memory back.
template <class Reclaim>
std::vector<model::Scenario> reclaim_scenarios() {
    return {};  // TODO
}

// Bell() with prepare(), cancel(), sleep(ticket) and wake_one(), as Parking
// (structures.hpp): one thread sleeps until there is work, and another thread
// brings work.
template <class Bell>
std::vector<model::Scenario> bell_scenarios() {
    return {};  // TODO
}

}  // namespace w38
