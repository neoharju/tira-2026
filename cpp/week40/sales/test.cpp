// Tests of the query engine. They know only the contract in sales.hpp.
#include <doctest/doctest.h>

#include <algorithm>
#include <cstdint>
#include <limits>
#include <memory>
#include <vector>

#include "sales.hpp"
#include "test_tools.hpp"

using namespace w40;

namespace {

const SalesTable& table() {
    static const SalesTable t = make_table(optimized ? 1'000'003 : 100'003, 40);
    return t;
}
SalesOptions with(int threads) {
    SalesOptions o;
    o.threads = threads;
    return o;
}

}  // namespace

TEST_CASE("sales: the rows are in the sequence of the days") {
    const SalesTable& t = table();
    CHECK(std::ranges::is_sorted(t.day));
    CHECK(t.day.front() == 0);
    CHECK(t.day.back() == days - 1);
}

TEST_CASE("sales: the check finds what is wrong") {
    std::vector<SalesRequest> r(1);
    r[0].question = {100, 200, 100, 50'000};
    r[0].answer = answer_sales(table(), r[0].question);
    REQUIRE(r[0].answer.best.size() == 10);
    r[0].reply();
    CHECK(check_sales(r, table()) == "");
    r[0].answer.best[4].turnover += 1;
    CHECK(check_sales(r, table()) != "");
    r[0].answer.best[4].turnover -= 1;
    r[0].answer.best.pop_back();
    CHECK(check_sales(r, table()) != "");
}

TEST_CASE("sales: right answers under stress") {
    for (int threads : {4, 8}) {
        CAPTURE(threads);
        std::vector<SalesRequest> requests(optimized ? 2'000 : 300);
        ask_sales(std::span(requests), 1);
        const int before = threads_before();
        const std::unique_ptr<SalesService> service = make_sales(table(), with(threads));
        send_all(*service, std::span(requests), 10);  // always_accepted requests on their way
        CHECK(at_most_threads(before + threads));     // now all threads are there, also those of OpenMP
        CHECK(count(std::span<const SalesRequest>(requests), Status::rejected) == 0);
        CHECK(check_sales(requests, table()) == "");
    }
}

TEST_CASE("sales: no rows, all rows, and one day") {
    constexpr std::int32_t max = std::numeric_limits<std::int32_t>::max(), min = std::numeric_limits<std::int32_t>::min();
    for (std::size_t rows : {std::size_t{1}, std::size_t{2047}, std::size_t{2049}, std::size_t{40'001}}) {
        CAPTURE(rows);
        const SalesTable t = make_table(rows, rows);
        const std::unique_ptr<SalesService> service = make_sales(t, with(8));
        std::vector<SalesRequest> requests;
        const SalesQuestion questions[] = {{0, days, 0, 200'000},     {min, max, min, max},       {0, 0, 0, 200'000},  {10, 5, 0, 200'000},
                                           {0, days, 500, 500},       {0, days, 900, 100},        {0, 1, 0, 200'000},  {days - 1, days, 0, 200'000},
                                           {days, days + 9, 0, 9999}, {-9, 0, 0, 200'000},        {min, 1, 100, max},  {days / 2, days / 2 + 1, 0, max},
                                           {0, days, t.price[0], t.price[0] + 1}};
        requests = std::vector<SalesRequest>(std::size(questions));
        for (std::size_t i = 0; i < std::size(questions); ++i) requests[i].question = questions[i];
        send_all(*service, std::span(requests));
        CHECK(check_sales(requests, t) == "");
        CHECK(requests[2].answer.best.empty());
        CHECK(requests[12].answer.best.size() >= 1);
    }
}

TEST_CASE("sales: products with the same turnover come in the sequence of their numbers") {
    SalesTable t = make_table(20'000, 5);  // about 8 rows for each day
    std::ranges::fill(t.price, 1'000);
    std::ranges::fill(t.quantity, 2);
    const std::unique_ptr<SalesService> service = make_sales(t, with(8));
    std::vector<SalesRequest> requests(300);
    for (std::size_t i = 0; i < requests.size(); ++i) {
        const auto day = static_cast<std::int32_t>(8 * i);
        requests[i].question = {day, day + 1 + day % 7, 1'000, 1'001};
    }
    send_all(*service, std::span(requests));
    CHECK(check_sales(requests, t) == "");
}

TEST_CASE("sales: a service that ends answers or rejects everybody") {
    check_shutdown([] { return make_sales(table(), with(8)); }, [](std::span<SalesRequest> requests) { ask_sales(requests, 3); }, 2000);
}
