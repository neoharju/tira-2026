// Week 40: a system under test, with its data, its questions, its goal and the
// check of its answers. The benchmark, the sweep and the grader see all systems
// through this interface. This file is given.
#pragma once
#include <functional>
#include <memory>
#include <span>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#include "load.hpp"
#include "service.hpp"

namespace w40 {

// The goal: at `rate` requests in a second, 99 % of all requests have their
// answer after at most `p99_ms` milliseconds, at most 1 request in 1000 is
// rejected or lost, and no answer is wrong.
struct Goal {
    double rate = 0;
    double p99_ms = 0;
};

// A run has three steps: ask, then send or send_closed, then check. Each run needs
// its own ask, because a service answers a request only one time. We want to see
// what the service does in the second step, and the other two also use the cores.
class Bench {
public:
    virtual ~Bench() = default;
    // Makes a new service. The old one ends first.
    virtual void start(const Options& options) = 0;
    // Makes new questions for one run.
    virtual void ask(const Load& load) = 0;
    // Sends them at their planned times.
    virtual Result send() = 0;
    // Sends the same questions with `clients` threads, each one after its last answer.
    virtual Result send_closed(int clients) = 0;
    // Throws std::runtime_error if an answer is wrong.
    virtual void check() = 0;
};

struct System {
    std::string name;  // for example "store" or "links:2"
    std::string what;  // one line
    Goal goal;
    std::function<std::unique_ptr<Bench>()> load;  // reads or makes the data. This can take some seconds
    bool graded = true;                            // false: only if somebody asks for it by its name
};

// All systems of this build: the worked example, and the four systems of the
// capstone if the folder `systems` is there.
[[nodiscard]] std::vector<System> all_systems();

// Makes a Bench from a workload W, which has:
//   W::Service                                       the type of the service
//   std::unique_ptr<W::Service> start(options)       a new service with the data of the workload
//   void ask(span<Request>, span<const uint64_t> arrivals, uint64_t seed)     new questions
//   std::string check(span<const Request>)           "" if all answers are right
template <class W>
class BenchOf final : public Bench {
public:
    using Request = typename W::Service::Request;

    template <class... Args>
    explicit BenchOf(Args&&... args) : workload_(std::forward<Args>(args)...) {}

    void start(const Options& options) override {
        options_ = options;
        service_.reset();
        late_ = false;
        requests_.clear();
        service_ = workload_.start(options);
    }

    void ask(const Load& load) override {
        end_if_late();
        if (!service_) start(options_);
        load_ = load;
        arrivals_ = poisson_arrivals(load.rate, load.warmup + load.seconds, load.seed);
        requests_ = std::vector<Request>(arrivals_.size());
        workload_.ask(std::span<Request>(requests_), arrivals_, load.seed);
    }

    Result send() override {
        const Result result = run_open_loop(*service_, std::span<Request>(requests_), std::span<const std::uint64_t>(arrivals_), load_);
        late_ = result.pending > 0;
        return result;
    }

    Result send_closed(int clients) override { return run_closed_loop(*service_, std::span<Request>(requests_), clients); }

    void check() override {
        end_if_late();
        if (const std::string wrong = workload_.check(std::span<const Request>(requests_)); !wrong.empty()) throw std::runtime_error(wrong);
    }

private:
    // A service that was too slow still has some of the requests. It rejects them when it ends.
    void end_if_late() {
        if (late_) service_.reset();
        late_ = false;
    }

    W workload_;
    Options options_;
    Load load_;
    std::vector<std::uint64_t> arrivals_;
    std::vector<Request> requests_;  // before service_: the service can have requests until it ends
    std::unique_ptr<typename W::Service> service_;
    bool late_ = false;
};

}  // namespace w40
