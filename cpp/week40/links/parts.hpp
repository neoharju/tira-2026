// Parts that the versions 1 to 5 of the worked example share.
#pragma once
#include <immintrin.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <deque>
#include <format>
#include <fstream>
#include <functional>
#include <iterator>
#include <mutex>
#include <span>
#include <stop_token>
#include <string>
#include <string_view>
#include <thread>
#include <utility>
#include <vector>

#include "dispatcher.hpp"
#include "service.hpp"

namespace w40 {

// ---------------------------------------------------------------- The log
//
// add() copies a line into a buffer, and this is all that a worker waits for. A
// thread writes the buffer to the file 100 times in a second, with one write
// for all lines that came in the meantime.
class LogWriter {
public:
    explicit LogWriter(const std::string& path) : file_(path, std::ios::app), thread_([this](const std::stop_token& stop) { run(stop); }) {}

    void add(std::uint64_t time, std::string_view code) {
        const std::lock_guard lock(mutex_);
        std::format_to(std::back_inserter(buffer_), "{} {}\n", time, code);
    }

private:
    void run(const std::stop_token& stop) {
        name_thread("log");
        std::string lines;
        for (bool last = false; !last;) {
            {
                std::unique_lock lock(mutex_);
                wake_.wait_for(lock, stop, std::chrono::milliseconds(10), [] { return false; });
                last = stop.stop_requested();  // then the workers have ended, and this swap gets the last lines
                lines.swap(buffer_);           // the workers get an empty buffer, and they do not wait for the file
            }
            if (!lines.empty()) file_.write(lines.data(), static_cast<std::streamsize>(lines.size())).flush();
            lines.clear();
        }
    }

    std::ofstream file_;
    std::mutex mutex_;  // for buffer_
    std::condition_variable_any wake_;
    std::string buffer_;
    std::jthread thread_;  // the last member: it ends before the others go away
};

// ---------------------------------------------------------------- The hand-over
//
// The dispatcher of dispatcher.hpp wakes a worker for each request. This one
// does two things to avoid it. A worker that comes to the queue takes its share
// of all requests that wait there, and not only one. And a worker that finds
// the queue empty looks at it again and again for `patience`, before it sleeps.
template <class Request>
class BatchDispatcher {
public:
    using Batch = std::span<Request* const>;
    using Handler = std::function<void(Batch, int)>;

    static constexpr std::size_t max_batch = 64;
    static constexpr std::uint64_t patience = 50'000;  // ns

    // With `limit` requests in the queue, push() rejects the next one.
    BatchDispatcher(int threads, Handler handle, std::size_t limit = ~std::size_t{0}, std::string name = "worker ")
        : handle_(std::move(handle)), limit_(limit), name_(std::move(name)) {
        for (int w = 0; w < threads; ++w) threads_.emplace_back([this, w, threads] { work(w, static_cast<std::size_t>(threads)); });
    }
    ~BatchDispatcher() {
        {
            const std::lock_guard lock(mutex_);
            stopped_ = true;
            waiting_.store(1, std::memory_order_relaxed);  // the workers that look at the queue come and see it
        }
        ready_.notify_all();
        threads_.clear();  // joins
        for (Request* r : queue_) r->reject();
    }

    void push(Request& request) {
        bool wake = false;
        {
            const std::lock_guard lock(mutex_);
            if (queue_.size() >= limit_) {
                request.reject();
                return;
            }
            queue_.push_back(&request);
            waiting_.store(queue_.size(), std::memory_order_relaxed);
            wake = looking_ == 0 && sleeping_ > 0;  // somebody who looks at the queue will come without a signal
        }
        if (wake) ready_.notify_one();
    }

private:
    void work(int worker, std::size_t threads) {
        name_thread(name_ + std::to_string(worker));
        std::vector<Request*> batch;
        batch.reserve(max_batch);
        for (;;) {
            bool more = false;
            {
                std::unique_lock lock(mutex_);
                if (queue_.empty() && !stopped_) look(lock);
                while (queue_.empty() && !stopped_) {
                    ++sleeping_;
                    ready_.wait(lock);
                    --sleeping_;
                }
                if (stopped_) return;
                const std::size_t share = std::clamp<std::size_t>(queue_.size() / threads, 1, max_batch);
                const auto end = queue_.begin() + static_cast<std::ptrdiff_t>(share);
                batch.assign(queue_.begin(), end);
                queue_.erase(queue_.begin(), end);
                waiting_.store(queue_.size(), std::memory_order_relaxed);
                more = !queue_.empty() && looking_ == 0 && sleeping_ > 0;
            }
            if (more) ready_.notify_one();  // there is work for one more: this worker is busy now, and it must not keep it
            handle_(batch, worker);
        }
    }

    // Looks at the length of the queue without the lock, until there is something or the patience ends.
    void look(std::unique_lock<std::mutex>& lock) {
        ++looking_;
        lock.unlock();
        const std::uint64_t end = now_ns() + patience;
        while (waiting_.load(std::memory_order_relaxed) == 0 && now_ns() < end) _mm_pause();
        lock.lock();
        --looking_;
    }

    Handler handle_;
    std::size_t limit_;
    std::string name_;  // of the threads
    std::mutex mutex_;
    std::condition_variable ready_;
    std::deque<Request*> queue_;
    int looking_ = 0, sleeping_ = 0;
    bool stopped_ = false;
    alignas(64) std::atomic<std::size_t> waiting_{0};  // the length of the queue, for the workers that look at it
    std::vector<std::jthread> threads_;
};

// ---------------------------------------------------------------- The top ten

using Popular = std::pair<std::string, std::uint64_t>;  // a code and its clicks

inline bool more_popular(const Popular& a, const Popular& b) { return a.second > b.second || (a.second == b.second && a.first < b.first); }

// Keeps the ten most popular links of all that it sees, as a heap with the least popular one at the front.
class TopTen {
public:
    void see(const std::string& code, std::uint64_t clicks) {
        if (best_.size() == 10) {
            if (clicks < best_.front().second) return;  // nearly all links end here, without a copy of the code
            Popular p{code, clicks};
            if (!more_popular(p, best_.front())) return;
            std::ranges::pop_heap(best_, more_popular);
            best_.back() = std::move(p);
        } else {
            best_.emplace_back(code, clicks);
        }
        std::ranges::push_heap(best_, more_popular);
    }
    std::vector<Popular> list() const {
        std::vector<Popular> sorted = best_;
        std::ranges::sort(sorted, more_popular);
        return sorted;
    }

private:
    std::vector<Popular> best_;
};

}  // namespace w40
