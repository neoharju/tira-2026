// Week 40: the query engine of week 36 as a service. This file says what the
// service must do, and workload.cpp checks it. Both are given, and the grader
// uses its own copies. How the service does it is in systems/sales.
#pragma once
#include <cstddef>
#include <cstdint>
#include <memory>
#include <span>
#include <string>
#include <vector>

#include "service.hpp"

namespace w40 {

// Seven years of sales of a shop, in columns. The rows are in the sequence in
// which the shop wrote them, so `day` never goes down.
struct SalesTable {
    std::vector<std::int32_t> day;       // 0 ... days - 1
    std::vector<std::int32_t> product;   // 0 ... products - 1. Some products sell much better than others
    std::vector<std::int32_t> quantity;  // 1 ... 50
    std::vector<std::int32_t> price;     // of one item, in cents: 100 ... 99,999
    std::size_t rows() const { return day.size(); }
};
inline constexpr std::int32_t days = 2556, products = 2000;

SalesTable make_table(std::size_t rows, std::uint64_t seed);

//   SELECT product, COUNT(*), SUM(price * quantity) AS turnover FROM sales
//   WHERE day >= day_lo AND day < day_hi AND price >= price_lo AND price < price_hi
//   GROUP BY product ORDER BY turnover DESC, product LIMIT 10
struct SalesQuestion {
    std::int32_t day_lo = 0, day_hi = 0, price_lo = 0, price_hi = 0;
};

struct SalesRow {
    std::int32_t product;
    std::int64_t count, turnover;
    friend bool operator==(const SalesRow&, const SalesRow&) = default;
};

struct SalesAnswer {
    std::vector<SalesRow> best;  // at most 10 rows, and fewer if fewer products have a sale
};

// The contract:
//  * An answer is the exact result of the query.
//  * The service computes it from the rows. It can prepare information about the
//    table before the first request (statistics, an index), but it does not keep
//    results of queries, and it does not guess which prices will be asked for.
//  * The service starts at most options.threads threads, together with the
//    threads of OpenMP.
using SalesService = Service<SalesQuestion, SalesAnswer>;
using SalesRequest = SalesService::Request;

struct SalesOptions : Options {};

// Defined in systems/sales. The table stays where it is, and nobody changes it,
// until the service has ended.
std::unique_ptr<SalesService> make_sales(const SalesTable& table, const SalesOptions& options);

// The questions of a screen with charts: 80 % look at some days (1 to 7), 18 % at
// some weeks (30 to 90 days), and 2 % at one to seven years. Each one has its
// own range of prices.
void ask_sales(std::span<SalesRequest> requests, std::uint64_t seed);

// The answer, computed in the simplest way.
SalesAnswer answer_sales(const SalesTable& table, const SalesQuestion& question);

// An empty string if all answers are right, or what is wrong with the first bad one.
std::string check_sales(std::span<const SalesRequest> requests, const SalesTable& table);

}  // namespace w40
