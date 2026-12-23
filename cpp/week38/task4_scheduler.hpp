// Task 4: a scheduler that steals work. Now it has one queue behind one mutex, and
// all threads meet there for each task.
#pragma once
#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <mutex>
#include <thread>
#include <vector>

#include "env.hpp"
#include "structures.hpp"
#include "task3_deque.hpp"
#include "tasking.hpp"

namespace w38 {

// Runs tasks on `threads` threads: the thread that calls run(), and threads - 1
// others that live as long as the scheduler.
class Scheduler {
public:
    explicit Scheduler(unsigned threads) {
        for (unsigned i = 1; i < threads; ++i) threads_.emplace_back([this] { work_until([this] { return stop_; }); });
    }
    ~Scheduler() {
        {
            std::scoped_lock lock(mutex_);
            stop_ = true;
        }
        wake_.notify_all();
    }  // threads_ is the last member, so its destructor waits for the threads first
    Scheduler(const Scheduler&) = delete;
    Scheduler& operator=(const Scheduler&) = delete;

    // Calls f() on this thread. f and all tasks can use Group (tasking.hpp). One call
    // at a time.
    template <class F>
    void run(F&& f) {
        f();
    }

    // The rest is for Group, and only the threads of the scheduler call it, during
    // run(). Tasks do not throw.

    // Takes a new task. While there is a task that nobody has started, no thread
    // sleeps for long: each thread without work finds it.
    void push(Task* task) {
        {
            std::scoped_lock lock(mutex_);
            tasks_.push_back(task);
        }
        wake_.notify_one();
    }
    // Returns when `open` is 0. Until then, this thread runs tasks, and it sleeps if
    // there are none.
    void wait(const std::atomic<std::uint32_t>& open) {
        work_until([&] { return open.load(std::memory_order_acquire) == 0; });
    }

private:
    template <class Done>
    void work_until(Done done) {
        std::unique_lock lock(mutex_);
        for (;;) {
            wake_.wait(lock, [&] { return done() || !tasks_.empty(); });
            if (done()) return;
            Task* const task = tasks_.back();
            tasks_.pop_back();
            lock.unlock();
            const bool last = task->run();
            lock.lock();
            if (last) wake_.notify_all();
        }
    }

    std::mutex mutex_;
    std::condition_variable wake_;
    std::vector<Task*> tasks_;
    bool stop_ = false;
    std::vector<std::jthread> threads_;
};

}  // namespace w38
