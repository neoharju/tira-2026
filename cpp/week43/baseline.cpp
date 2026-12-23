// The simple version of task 6, for the host, and the table without buckets for the benchmark of task 7.
#include <atomic>

#include "tasks.hpp"

namespace w43::baseline {

namespace {

// Tries to put a pair into a slot. The result is false if the slot has another key.
bool insert_at(Slot& place, Slot pair) {
    const std::atomic_ref<Slot> slot{place};
    Slot old = slot.load(std::memory_order_relaxed);
    if (old == empty && slot.compare_exchange_strong(old, pair, std::memory_order_relaxed)) return true;
    if (key_of(old) != key_of(pair)) return false;
    while (pair < old && !slot.compare_exchange_weak(old, pair, std::memory_order_relaxed)) {}  // the smaller value stays
    return true;
}

// All cores put pairs into the table at the same time. A core takes an empty slot with compare-and-swap.
template <std::size_t size>  // the number of slots in a bucket
void insert_all(std::span<const Slot> pairs, std::span<Slot> table) {
    const std::size_t buckets = table.size() / size;
#pragma omp parallel for schedule(static)
    for (std::size_t i = 0; i < pairs.size(); ++i) {
        const std::uint32_t key = key_of(pairs[i]);
        bool done = false;
        for (std::size_t bucket = first_bucket(key, buckets); !done; bucket = next_bucket(bucket, key, buckets))
            for (std::size_t s = 0; s < size && !done; ++s) done = insert_at(table[size * bucket + s], pairs[i]);
    }
}

}  // namespace

void insert(std::span<const Slot> pairs, std::span<Slot> table) { insert_all<bucket_size>(pairs, table); }

void insert_without_buckets(std::span<const Slot> pairs, std::span<Slot> table) { insert_all<1>(pairs, table); }

}  // namespace w43::baseline
