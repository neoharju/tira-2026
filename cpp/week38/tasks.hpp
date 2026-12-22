// Week 38: the overview. The tasks of this week are templates, so each one is a
// header, and its contract stands there, above the code that you change:
//
//   task 1: SpscRing                       (task1_spsc.hpp)
//   task 2: MpmcQueue                      (task2_mpmc.hpp)
//   task 3: WorkDeque                      (task3_deque.hpp)
//   task 4: Scheduler                      (task4_scheduler.hpp)
//   task 5: Epochs                         (task5_epochs.hpp)
//   task 6: OlcTree::find, OlcTree::scan   (task6_olc.hpp; the tree is in tree.hpp)
//   task 7: is_linearizable                (task7_linearizable.hpp)
//   task 8: ring_scenarios, ...            (task8_scenarios.hpp)
//
// The environment Env is in env.hpp, and the model checker is in model.hpp. If the
// checks at the end of this file fail, an interface has changed.
#pragma once
#include <concepts>
#include <cstddef>
#include <cstdint>
#include <optional>

#include "task1_spsc.hpp"
#include "task2_mpmc.hpp"
#include "task3_deque.hpp"
#include "task4_scheduler.hpp"
#include "task5_epochs.hpp"
#include "task6_olc.hpp"
#include "task7_linearizable.hpp"
#include "task8_scenarios.hpp"

namespace w38 {

template <class Q, class T>
concept BoundedQueue = std::constructible_from<Q, std::size_t> && requires(Q q, T value) {
    { q.try_push(value) } -> std::same_as<bool>;
    { q.try_pop() } -> std::same_as<std::optional<T>>;
};
static_assert(BoundedQueue<SpscRing<Real, int>, int> && BoundedQueue<SpscRing<Model, int>, int>);
static_assert(BoundedQueue<MpmcQueue<Real, int>, int> && BoundedQueue<MpmcQueue<Model, int>, int>);

template <class D, class T>
concept StealingDeque = std::constructible_from<D, std::size_t> && requires(D d, const D c, T value) {
    { d.push(value) } -> std::same_as<void>;
    { d.pop() } -> std::same_as<std::optional<T>>;
    { d.steal() } -> std::same_as<std::optional<T>>;
    { c.empty() } -> std::same_as<bool>;
};
static_assert(StealingDeque<WorkDeque<Real, int>, int> && StealingDeque<WorkDeque<Model, int>, int>);

template <class R, class Env>
concept Reclaimer = std::constructible_from<R, unsigned, std::size_t> && requires(R r, const typename Env::template atomic<int*> pointer, int* node) {
    { r.enter(0u).protect(pointer) } -> std::same_as<int*>;
    { r.retire(0u, node) } -> std::same_as<void>;
    { r.waiting(0u) } -> std::same_as<std::size_t>;
};
static_assert(Reclaimer<Epochs<Real>, Real> && Reclaimer<Epochs<Model>, Model>);

}  // namespace w38
