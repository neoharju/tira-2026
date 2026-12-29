// Week 36: the hash table of the baseline of task 4. This file is given.
#pragma once
#include <cstddef>
#include <cstdint>
#include <span>
#include <unordered_map>
#include <vector>

namespace w36::baseline {

// std::unordered_map: each key is a node in a list of its bucket.
class GroupTable {
public:
    explicit GroupTable(std::size_t expected_groups = 1024) {
        ids_.reserve(expected_groups);
        keys_.reserve(expected_groups);
    }
    void find_or_insert(std::span<const std::uint64_t> keys, std::span<std::uint32_t> ids) {
        for (std::size_t i = 0; i < keys.size(); ++i) {
            const auto [it, added] = ids_.try_emplace(keys[i], static_cast<std::uint32_t>(keys_.size()));
            if (added) keys_.push_back(keys[i]);
            ids[i] = it->second;
        }
    }
    [[nodiscard]] std::size_t size() const { return keys_.size(); }
    [[nodiscard]] std::uint64_t key(std::uint32_t id) const { return keys_[id]; }

private:
    std::unordered_map<std::uint64_t, std::uint32_t> ids_;
    std::vector<std::uint64_t> keys_;
};

}  // namespace w36::baseline
