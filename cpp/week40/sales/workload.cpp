// The table and the questions for the query engine, the check, and the goal.
#include <algorithm>
#include <atomic>
#include <format>
#include <thread>

#include "load.hpp"
#include "sales.hpp"
#include "system.hpp"
#include "zipf.hpp"

namespace w40 {

SalesTable make_table(std::size_t rows, std::uint64_t seed) {
    const Zipf popular(products);
    Random random(seed);
    SalesTable t;
    for (auto* column : {&t.day, &t.product, &t.quantity, &t.price}) column->resize(rows);
    for (std::size_t i = 0; i < rows; ++i) {
        t.day[i] = static_cast<std::int32_t>(i * static_cast<std::size_t>(days) / rows);
        t.product[i] = static_cast<std::int32_t>(popular(random) * 1009 % products);  // the popular ones are not next to each other
        t.quantity[i] = 1 + static_cast<std::int32_t>(random.below(50));
        t.price[i] = 100 + static_cast<std::int32_t>(random.below(99'900));
    }
    return t;
}

void ask_sales(std::span<SalesRequest> requests, std::uint64_t seed) {
    Random random(seed);
    const auto between = [&](std::int32_t lo, std::int32_t hi) { return lo + static_cast<std::int32_t>(random.below(static_cast<std::uint64_t>(hi - lo) + 1)); };
    for (SalesRequest& r : requests) {
        const std::uint64_t dice = random.below(100);
        const std::int32_t length = dice < 80 ? between(1, 7) : dice < 98 ? between(30, 90) : between(365, days);
        const std::int32_t first = between(0, days - length), low = between(100, 50'000);
        r.question = {first, first + length, low, low + between(10'000, 50'000)};
    }
}

SalesAnswer answer_sales(const SalesTable& t, const SalesQuestion& q) {
    std::vector<SalesRow> groups(static_cast<std::size_t>(products));
    for (std::int32_t p = 0; p < products; ++p) groups[static_cast<std::size_t>(p)] = {p, 0, 0};
    const auto row_of = [&](std::int32_t day) { return static_cast<std::size_t>(std::ranges::lower_bound(t.day, day) - t.day.begin()); };
    const std::size_t end = row_of(q.day_hi);
    for (std::size_t i = row_of(q.day_lo); i < end; ++i) {
        if (t.price[i] < q.price_lo || t.price[i] >= q.price_hi) continue;
        SalesRow& g = groups[static_cast<std::size_t>(t.product[i])];
        g.count += 1;
        g.turnover += std::int64_t{t.price[i]} * t.quantity[i];
    }
    std::erase_if(groups, [](const SalesRow& g) { return g.count == 0; });
    std::ranges::sort(groups, [](const SalesRow& a, const SalesRow& b) { return a.turnover != b.turnover ? a.turnover > b.turnover : a.product < b.product; });
    groups.resize(std::min<std::size_t>(groups.size(), 10));
    return {groups};
}

std::string check_sales(std::span<const SalesRequest> requests, const SalesTable& table) {
    std::atomic<std::size_t> next{0}, bad{requests.size()};
    {
        std::vector<std::jthread> threads;
        for (unsigned t = 0; t < std::max(1u, std::thread::hardware_concurrency()); ++t)
            threads.emplace_back([&] {
                for (std::size_t i = next.fetch_add(1); i < requests.size() && bad == requests.size(); i = next.fetch_add(1))
                    if (requests[i].status() == Status::answered && requests[i].answer.best != answer_sales(table, requests[i].question).best) bad = i;
            });
    }
    if (bad == requests.size()) return {};
    const SalesQuestion& q = requests[bad].question;
    return std::format("the answer for the days {} to {} and the prices {} to {} is wrong", q.day_lo, q.day_hi, q.price_lo, q.price_hi);
}

namespace {

class SalesWorkload {
public:
    using Service = SalesService;

    std::unique_ptr<Service> start(const Options& options) {
        SalesOptions o;
        o.threads = options.threads;
        return make_sales(table_, o);
    }
    void ask(std::span<SalesRequest> requests, std::span<const std::uint64_t>, std::uint64_t seed) { ask_sales(requests, seed); }
    std::string check(std::span<const SalesRequest> requests) const { return check_sales(requests, table_); }

private:
    SalesTable table_ = make_table(8'000'000, 40);
};

}  // namespace

void add_sales(std::vector<System>& systems) {
    systems.push_back({.name = "sales",
                       .what = "the query engine of week 36: the ten best products of some days, in a table with 8,000,000 sales",
                       .goal = {.rate = 5'000, .p99_ms = 20},  // provisional
                       .load = [] { return std::make_unique<BenchOf<SalesWorkload>>(); }});
}

}  // namespace w40
