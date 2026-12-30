// Week 38: tasks for a scheduler (given), and a tree that is not balanced, which
// the benchmark of task 4 walks through.
#pragma once
#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <numeric>
#include <utility>
#include <vector>

namespace w38 {

// A piece of work. It runs one time, on any thread.
class Task {
public:
    virtual ~Task() = default;
    Task(const Task&) = delete;
    Task& operator=(const Task&) = delete;

    // Does the work and deletes the task. True: it was the last open task of its
    // group, so a thread can be waiting for exactly this (Scheduler::wait). Do not
    // touch the task or its group after this call: both can be gone.
    bool run() {
        std::atomic<std::uint32_t>& open = open_;
        bool is_last = false;
        {
            std::unique_ptr<Task> self(this);
            struct Finish {
                std::unique_ptr<Task>& task;
                std::atomic<std::uint32_t>& open_count;
                bool& last_done;
                ~Finish() {
                    task.reset();
                    last_done = open_count.fetch_sub(1, std::memory_order_acq_rel) == 1;
                }
            } finish{self, open, is_last};
            work();
        }
        return is_last;
    }

protected:
    explicit Task(std::atomic<std::uint32_t>& open) : open_(open) {}

private:
    virtual void work() = 0;
    std::atomic<std::uint32_t>& open_;  // how many tasks of the group are not done yet
};

// The tasks that one function waits for. S is a scheduler: Scheduler (task 4), or
// baseline::CentralScheduler. Use it on the threads of the scheduler, in run().
//
//   Group group(scheduler);
//   group.spawn([&] { a = fib(n - 1); });  // later, and perhaps on another thread
//   const int b = fib(n - 2);
//   group.wait();                          // now `a` is there
template <class S>
class Group {
public:
    explicit Group(S& scheduler) : scheduler_(scheduler) {}
    ~Group() { wait(); }
    Group(const Group&) = delete;
    Group& operator=(const Group&) = delete;

    template <class F>
    void spawn(F f) {
        open_.fetch_add(1, std::memory_order_relaxed);
        scheduler_.push(new Call<F>(open_, std::move(f)));
    }
    // Returns when all tasks of the group are done. Until then, the thread works on
    // any tasks that it finds.
    void wait() { scheduler_.wait(open_); }

private:
    template <class F>
    class Call final : public Task {
    public:
        Call(std::atomic<std::uint32_t>& open, F f) : Task(open), f_(std::move(f)) {}

    private:
        void work() override { f_(); }
        F f_;
    };

    S& scheduler_;
    std::atomic<std::uint32_t> open_{0};
};

// ---------------------------------------------------------------- A tree that is not balanced
//
// Nobody stores this tree. A node is a number, and a hash of the number says how
// many children it has: most nodes have none, and a few have 8. So nobody knows how
// large a subtree is until somebody has walked through it. The idea is from UTS,
// the Unbalanced Tree Search benchmark (Olivier and others, 2006).
struct RandomTree {
    std::uint64_t seed = 1;
    int top = 500;            // the children of the root
    double branching = 0.98;  // the mean number of children of the other nodes: below 1, or the tree never ends
    int work = 20;            // rounds of hashing for each node: what a node costs

    struct Node {
        std::uint64_t id;
        int children;
    };
    [[nodiscard]] Node root() const { return {hash(seed), top}; }
    [[nodiscard]] Node child(const Node& parent, int i) const {
        std::uint64_t id = parent.id ^ static_cast<std::uint64_t>(i + 1);
        for (int r = 0; r < work; ++r) id = hash(id);
        return {id, static_cast<double>(id >> 11) * 0x1p-53 < branching / 8 ? 8 : 0};
    }

    [[nodiscard]] static std::uint64_t hash(std::uint64_t x) {
        x += 0x9E3779B97F4A7C15ULL;
        x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
        x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
        return x ^ (x >> 31);
    }
};

// The number of nodes in the subtree of `node`, on one thread.
[[nodiscard]] inline std::uint64_t count_nodes(const RandomTree& tree, RandomTree::Node node) {
    std::uint64_t count = 0;
    std::vector<RandomTree::Node> open = {node};
    while (!open.empty()) {
        node = open.back();
        open.pop_back();
        ++count;
        for (int i = 0; i < node.children; ++i) open.push_back(tree.child(node, i));
    }
    return count;
}

// The same with a task for each node. Call it in scheduler.run().
template <class S>
[[nodiscard]] std::uint64_t count_nodes(S& scheduler, const RandomTree& tree, RandomTree::Node node) {
    if (node.children == 0) return 1;
    const auto children = static_cast<std::size_t>(node.children);
    std::array<std::uint64_t, 8> few{};
    std::vector<std::uint64_t> many(children > few.size() ? children : 0);
    std::uint64_t* const counts = many.empty() ? few.data() : many.data();
    Group group(scheduler);
    for (std::size_t i = 0; i < children; ++i)
        group.spawn([&scheduler, &tree, &node, counts, i] { counts[i] = count_nodes(scheduler, tree, tree.child(node, static_cast<int>(i))); });
    group.wait();
    return std::accumulate(counts, counts + children, std::uint64_t{1});
}

}  // namespace w38
