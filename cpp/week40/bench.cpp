// Week 40: does a system reach its goal? This file is given.
#include <algorithm>
#include <cstdlib>
#include <exception>
#include <fstream>
#include <optional>
#include <print>

#include "dispatcher.hpp"
#include "profiler.hpp"
#include "report.hpp"
#include "tira.hpp"
#include "usage.hpp"

namespace {

using namespace w40;

constexpr std::string_view help = R"(w40_bench                        the goal of each graded system of this build: three rounds with new requests
w40_bench store                  the goal of one system: store, search, routes, sales, links:0 ... links:5
w40_bench links:0 --rate 20000   another rate, without a goal
  --seconds 5      the length of a round
  --threads 8      how many threads the service can start
  --use            what each thread did: on a core, ready without a core, asleep
  --profile wall   where the threads are, also when they wait. The stacks go to links-0.folded
  --profile cpu    where the cores are
  --closed 8       a closed loop with 8 clients, to see what it hides
)";

struct Setting {
    std::string system;
    double rate = 0;  // 0: the goal
    double seconds = 5;
    int threads = 8, closed = 0;
    bool use = false;
    std::string profile;
};

void write_profile(Profiler& profiler, const std::string& system) {
    auto stacks = profiler.stop();
    std::erase_if(stacks, [](const auto& s) { return s.first.starts_with("client;") && !s.first.contains("submit"); });  // the client only waits for the next time
    std::string file = system + ".folded";
    std::ranges::replace(file, ':', '-');
    std::ofstream out(file);
    if (!out) {
        std::println(stderr, "warning: could not open {} for writing profile", file);
    } else {
        for (const auto& [stack, count] : stacks) out << stack << ' ' << count << '\n';
        out.flush();
        if (!out) std::println(stderr, "warning: failed to write profile to {}", file);
    }
    std::print("{}  all stacks are in {}: open it in https://speedscope.app\n", profile_table(stacks), file);
}

// The threads of the service that did something in this run.
int busy_threads(const std::vector<ThreadUsage>& threads) {
    return static_cast<int>(std::ranges::count_if(threads, [](const ThreadUsage& t) { return !t.caller && t.on_core > 0.001; }));
}

struct Round {
    bool ok = false;
    bool wrong = false;
};

Round run(Bench& bench, const Setting& s, const Load& load, const Goal* goal) {
    bench.ask(load);
    const UsageMeter meter;
    std::optional<Profiler> profiler;
    if (!s.profile.empty()) profiler.emplace(s.profile == "cpu" ? Clock::cpu : Clock::wall);
    const Result r = s.closed ? bench.send_closed(s.closed) : bench.send();
    const std::vector<ThreadUsage> threads = meter.threads();
    if (profiler) write_profile(*profiler, s.system);
    try {
        bench.check();
    } catch (const std::exception& error) {
        std::println("  WRONG: {}", error.what());
        return {.ok = false, .wrong = true};
    }
    std::println("  {:>9.0f} requests/s {}", s.closed ? r.throughput : load.rate, describe(r));
    if (!s.closed && ms(r.delay.percentile(99)) > 0.2)
        std::println("            the client was late (p99 {:.3f} ms): submit() takes too long, or the computer has other work", ms(r.delay.percentile(99)));
    if (s.use) std::print("{}", usage_table(threads));
    const int busy = busy_threads(threads);
    const bool few = s.closed || busy <= s.threads;
    if (!few) std::println("            TOO MANY THREADS: {} threads worked, and the service can have {}", busy, s.threads);
    const bool fast = goal && answered_part(r) >= 0.999 && ms(r.latency.percentile(99)) <= goal->p99_ms;
    return {.ok = fast && few, .wrong = !few};
}

// Returns true if more than half of the rounds reach the goal, and no answer is wrong.
bool measure(const System& system, Setting s, std::uint64_t salt) {
    constexpr int rounds = 3;
    s.system = system.name;
    std::println("{}: {}", system.name, system.what);
    const std::unique_ptr<Bench> bench = system.load();
    bench->start({.threads = s.threads});
    const bool has_goal = s.rate == 0 && s.closed == 0;
    int good = 0;
    bool wrong = false;
    for (int r = 0; r < (has_goal ? rounds : 1); ++r) {
        const Load load{.rate = s.rate > 0 ? s.rate : system.goal.rate, .seconds = s.seconds, .warmup = 1, .seed = tira::round_seed(salt, r)};
        const Round round = run(*bench, s, load, has_goal ? &system.goal : nullptr);
        good += round.ok, wrong |= round.wrong;
        if (wrong) break;
    }
    if (!has_goal) return !wrong;
    const bool ok = !wrong && good * 2 > rounds;
    // The grader reads this line.
    std::println("{} {:<8} goal: {:.0f} requests/s, p99 <= {:.1f} ms: {} of {} rounds  {}", system.graded ? "task2" : "     ", system.name, system.goal.rate,
                 system.goal.p99_ms, good, rounds, wrong ? "WRONG" : ok ? "ok" : "BELOW GOAL");
    return ok;
}

}  // namespace

int main(int argc, char** argv) {
    name_thread("client");
    Setting s;
    for (Arguments a(argc, argv, help); a.next();) {
        const std::string_view w = a.word();
        if (w == "--rate") s.rate = a.number();
        else if (w == "--seconds") s.seconds = a.number();
        else if (w == "--threads") s.threads = a.positive_int();
        else if (w == "--closed") s.closed = a.positive_int();
        else if (w == "--use") s.use = true;
        else if (w == "--profile") {
            s.profile = a.text();
            if (s.profile != "wall" && s.profile != "cpu") a.fail();
        } else if (w.starts_with("-") || !s.system.empty()) a.fail();
        else s.system = w;
    }
    check_cores(s.threads);
    std::uint64_t salt = 40;
    if (!s.system.empty()) return measure(find_system(s.system), s, salt) ? EXIT_SUCCESS : EXIT_FAILURE;
    bool ok = true;
    int measured = 0;
    for (const System& system : all_systems())
        if (system.graded) ok &= measure(system, s, ++salt), ++measured;
    if (measured == 0) std::print("This build has only the worked example: the folder week40/systems is missing.\n{}", help);
    return ok && measured > 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
