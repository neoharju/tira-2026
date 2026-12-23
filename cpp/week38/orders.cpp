// Week 38: which memory orders do your structures need? (given)
//
//   ./w38_orders [ring | queue | deque | epochs | tree]
//
// For each place in your code with an order that is stronger than relaxed, this
// program tries a weaker one, and it looks for a small random program (programs.hpp)
// that goes wrong. If it finds none, the order may be stronger than necessary. But
// this is no proof: the programs are small, and the checker does not know every
// effect of the memory model (model.hpp).
#include <algorithm>
#include <cstdint>
#include <format>
#include <map>
#include <print>
#include <string>
#include <string_view>
#include <tuple>
#include <utility>
#include <vector>

#include "programs.hpp"
#include "tasks.hpp"

using namespace w38;

namespace {

void table(std::string_view name, const std::vector<programs::Program>& programs, const model::Options& options) {
    using Place = std::tuple<std::string, unsigned, unsigned, std::string, std::string>;
    std::map<Place, std::pair<std::string, std::string>> places;  // the first program that goes wrong, and how
    for (const auto& p : programs) {
        if (const auto r = model::check(p.scenario, options); !r.ok) {
            std::println("{}: your code is not correct yet. {}\n{}", name, p.text, r.trace);
            return;
        }
        for (const model::Need& n : model::weaken_each(p.scenario, options)) {
            std::string file = n.weaken.file.substr(n.weaken.file.find_last_of('/') + 1);
            if (file == "programs.hpp") continue;  // the test itself
            auto& found = places[{std::move(file), n.weaken.line, n.weaken.column, n.operation,
                                  std::format("{} -> {}", model::name(n.was), model::name(n.weaken.order))}];
            if (found.first.empty() && !n.result.ok) found = {p.text, n.result.what};
        }
    }
    std::println("{}", name);
    for (const auto& [place, found] : places) {
        const auto& [file, line, column, operation, change] = place;
        std::println("  {:<24} {:<8} {:<20} {}", std::format("{}:{}", file, line), operation, change,
                     found.first.empty() ? std::string("no program needs it") : std::format("needed: {}", found.second));
        if (!found.first.empty()) std::println("  {:<24}   {}", "", found.first);
    }
}

template <class F>
std::vector<programs::Program> some(std::uint64_t count, F make) {
    std::vector<programs::Program> list;
    for (std::uint64_t seed = 1; seed <= count; ++seed) list.push_back(make(seed));
    return list;
}

}  // namespace

int main(int argc, char** argv) {
    const std::string_view only = argc > 1 ? argv[1] : "";
    const model::Options few{.executions = 3'000, .random = 2'000}, many{.executions = 20'000, .random = 20'000};
    if (std::string_view("ring").starts_with(only)) table("SpscRing", some(30, programs::random_ring_program<SpscRing<Model, int>>), few);
    if (std::string_view("queue").starts_with(only)) table("MpmcQueue", some(30, programs::random_queue_program<MpmcQueue<Model, int>>), few);
    if (std::string_view("deque").starts_with(only)) table("WorkDeque", some(60, programs::random_deque_program<WorkDeque<Model, int>>), few);
    if (std::string_view("epochs").starts_with(only)) {
        auto list = some(40, programs::random_table_program<Epochs<Model>>);
        table("Epochs", list, few);
        table("Epochs, four threads", {programs::four_threads_program<Epochs<Model>>()}, many);
    }
    if (std::string_view("tree").starts_with(only)) table("OlcTree", some(16, programs::random_tree_program<OlcTree<Model, 3>>), {.executions = 1'000, .random = 1'000});
}
