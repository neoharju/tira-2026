// Task 4: a hash table that gives each key of a GROUP BY the number of its
// group. Now this uses std::unordered_map, as the baseline does. Change the
// inside of the class as you want, but keep its public functions: the tests,
// the benchmark and the baseline of task 8 use them.
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <unordered_map>
#include <vector>

namespace w36 {

class GroupTable {
public:
    // A table for about `expected_groups` groups. It can grow.
    explicit GroupTable(std::size_t expected_groups = 1024) {
        ids_.reserve(expected_groups);
        keys_.reserve(expected_groups);
    }

    // For each key of a batch, the number of its group. The groups get the
    // numbers 0, 1, 2, ... in the sequence in which their keys come first.
    // ids.size() == keys.size().
    void find_or_insert(std::span<const std::uint64_t> keys, std::span<std::uint32_t> ids) {
        for (std::size_t i = 0; i < keys.size(); ++i) {
            const auto [it, added] = ids_.try_emplace(keys[i], static_cast<std::uint32_t>(keys_.size()));
            if (added) keys_.push_back(keys[i]);
            ids[i] = it->second;
        }
    }

    [[nodiscard]] std::size_t size() const { return keys_.size(); }                   // the number of groups
    [[nodiscard]] std::uint64_t key(std::uint32_t id) const { return keys_[id]; }     // the key of a group

private:
    std::unordered_map<std::uint64_t, std::uint32_t> ids_;
    std::vector<std::uint64_t> keys_;
};

}  // namespace w36
