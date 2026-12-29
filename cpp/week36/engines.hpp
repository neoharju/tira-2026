// Week 36: four ways to execute the query of table.hpp. This file is given.
// The benchmark of task 1 compares them.
#pragma once
#include <cstdint>
#include <span>

#include "table.hpp"

namespace w36::engine {

using Select = std::size_t (*)(std::span<const std::int32_t>, std::int32_t, std::int32_t, std::span<std::uint16_t>);
using Refine = std::size_t (*)(std::span<const std::int32_t>, std::span<const std::uint16_t>, std::int32_t, std::int32_t,
                               std::span<std::uint16_t>);

// One vector at a time (MonetDB/X100, DuckDB): batches of batch_size rows, a
// selection vector, and a primitive for each step.
[[nodiscard]] std::int64_t vectorized(const Sales& t, const Query& q, Select select, Refine refine);

// One row at a time (Volcano): a tree of operators and expressions with
// virtual functions. Each row goes through the tree.
[[nodiscard]] std::int64_t volcano(const Sales& t, const Query& q);

// One column at a time (MonetDB): each step reads whole columns and writes its
// whole result to memory before the next step starts.
[[nodiscard]] std::int64_t column_at_a_time(const Sales& t, const Query& q);

// One loop for this query, as a compiler for queries makes it (HyPer).
[[nodiscard]] std::int64_t fused(const Sales& t, const Query& q);

}  // namespace w36::engine
