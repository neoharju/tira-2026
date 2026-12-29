// Week 40: the simplest way to run a service on several threads. This file is
// given, and all starting systems use it. You can use something better in its
// place: write it in the folder of your system.
//
// submit() puts a request into one queue. `threads` workers wait for the queue.
// Each of them takes the oldest request, handles it, and comes back.
#pragma once
#include <pthread.h>

#include <condition_variable>
#include <deque>
#include <functional>
#include <mutex>
#include <string>
#include <thread>
#include <utility>
#include <vector>

namespace w40 {

// Gives the calling thread a name (at most 15 letters). Profilers, gdb, top -H
// and the tables of w40_bench show it.
inline void name_thread(const std::string& name) { pthread_setname_np(pthread_self(), name.substr(0, 15).c_str()); }

template <class Request>
class Dispatcher {
public:
    // handle(request, worker) answers one request. `worker` is 0 ... threads - 1.
    using Handler = std::function<void(Request&, int)>;

    Dispatcher(int threads, Handler handle) : handle_(std::move(handle)) {
        for (int w = 0; w < threads; ++w) threads_.emplace_back([this, w] { work(w); });
    }
    ~Dispatcher() { stop(); }

    void push(Request& request) {
        bool rejected = false;
        {
            const std::lock_guard lock(mutex_);
            if (stopped_) rejected = true;
            else queue_.push_back(&request);
        }
        if (rejected) {
            request.reject();
            return;
        }
        ready_.notify_one();
    }

    // Rejects all requests in the queue and joins the workers.
    void stop() {
        {
            const std::lock_guard lock(mutex_);
            stopped_ = true;
        }
        ready_.notify_all();
        threads_.clear();  // joins
        for (Request* r : queue_) r->reject();
        queue_.clear();
    }

private:
    void work(int worker) {
        name_thread("worker " + std::to_string(worker));
        for (;;) {
            Request* request = nullptr;
            {
                std::unique_lock lock(mutex_);
                ready_.wait(lock, [this] { return stopped_ || !queue_.empty(); });
                if (stopped_) return;
                request = queue_.front();
                queue_.pop_front();
            }
            handle_(*request, worker);
        }
    }

    Handler handle_;
    std::mutex mutex_;
    std::condition_variable ready_;
    std::deque<Request*> queue_;  // without a limit
    bool stopped_ = false;
    std::vector<std::jthread> threads_;
};

}  // namespace w40
