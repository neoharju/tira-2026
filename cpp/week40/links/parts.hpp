// Parts that the versions 1 to 5 of the worked example share.
#pragma once
#include <immintrin.h>
#include <stdlib.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <charconv>
#include <chrono>
#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <deque>
#include <filesystem>
#include <fstream>
#include <functional>
#include <mutex>
#include <span>
#include <stdexcept>
#include <stop_token>
#include <string>
#include <string_view>
#include <thread>
#include <utility>
#include <vector>

#include "dispatcher.hpp"
#include "service.hpp"

namespace w40 {

// ---------------------------------------------------------------- Private temp directory
//
// Creates a private 0700 directory via mkdtemp() and removes it on destruction,
// avoiding predictable /tmp filenames (CWE-377) and leaked temp files on test failure.
class TempLogDir {
public:
    explicit TempLogDir(std::string_view prefix = "w40-links-") {
        std::string pattern = (std::filesystem::temp_directory_path() / (std::string(prefix) + "XXXXXX")).string();
        if (::mkdtemp(pattern.data()) == nullptr) throw std::runtime_error("cannot create temporary directory");
        dir_ = std::move(pattern);
    }
    ~TempLogDir() {
        if (!dir_.empty()) {
            std::error_code error;
            std::filesystem::remove_all(dir_, error);
        }
    }
    TempLogDir(const TempLogDir&) = delete;
    TempLogDir& operator=(const TempLogDir&) = delete;
    TempLogDir(TempLogDir&& other) noexcept : dir_(std::move(other.dir_)) { other.dir_.clear(); }
    TempLogDir& operator=(TempLogDir&& other) noexcept {
        if (this != &other) {
            if (!dir_.empty()) {
                std::error_code error;
                std::filesystem::remove_all(dir_, error);
            }
            dir_ = std::move(other.dir_);
            other.dir_.clear();
        }
        return *this;
    }

    [[nodiscard]] const std::filesystem::path& path() const noexcept { return dir_; }
    [[nodiscard]] std::string file(std::string_view name) const { return (dir_ / name).string(); }

private:
    std::filesystem::path dir_;
};

// ---------------------------------------------------------------- The log
//
// add() formats outside the mutex into a stack buffer and appends to a bounded
// buffer with backpressure. When `async` is true, a background thread flushes
// the buffer 100 times in a second (and whenever half full); when `async` is
// false (for single-thread caps), add() writes directly without extra threads.
class LogWriter {
public:
    explicit LogWriter(const std::string& path, bool async = true, std::size_t max_buffer_bytes = std::size_t{64} << 20)
        : file_(path, std::ios::app), async_(async), max_buffer_bytes_(std::max<std::size_t>(max_buffer_bytes, 4096)) {
        if (!file_.is_open()) throw std::runtime_error("cannot open log file: " + path);
        if (async_) thread_ = std::jthread([this](const std::stop_token& stop) { run(stop); });
    }

    void add(std::uint64_t time, std::string_view code) {
        // Format outside the lock using zero-allocation std::to_chars for typical codes.
        std::array<char, 64> stack_line{};
        std::string heap_line;
        const char* data = nullptr;
        std::size_t len = 0;
        if (code.size() <= stack_line.size() - 22) {
            auto [ptr, ec] = std::to_chars(stack_line.data(), stack_line.data() + 20, time);
            (void)ec;
            *ptr++ = ' ';
            if (!code.empty()) {
                std::memcpy(ptr, code.data(), code.size());
                ptr += code.size();
            }
            *ptr++ = '\n';
            data = stack_line.data();
            len = static_cast<std::size_t>(ptr - stack_line.data());
        } else {
            heap_line.reserve(22 + code.size());
            std::array<char, 20> num{};
            auto [ptr, ec] = std::to_chars(num.data(), num.data() + num.size(), time);
            (void)ec;
            heap_line.append(num.data(), static_cast<std::size_t>(ptr - num.data()));
            heap_line.push_back(' ');
            heap_line.append(code);
            heap_line.push_back('\n');
            data = heap_line.data();
            len = heap_line.size();
        }

        if (!async_) {
            const std::lock_guard lock(mutex_);
            if (failed_ || !file_.write(data, static_cast<std::streamsize>(len)).flush()) {
                failed_ = true;
                throw std::runtime_error("log write failed");
            }
            return;
        }

        bool wake_writer = false;
        {
            std::unique_lock lock(mutex_);
            space_.wait(lock, [this] { return buffer_.size() < max_buffer_bytes_ || failed_; });
            if (failed_) throw std::runtime_error("log write failed");
            buffer_.append(data, len);
            wake_writer = buffer_.size() >= max_buffer_bytes_ / 2;
        }
        if (wake_writer) wake_.notify_one();
    }

    [[nodiscard]] bool failed() const {
        const std::lock_guard lock(mutex_);
        return failed_;
    }

private:
    void run(const std::stop_token& stop) {
        name_thread("log");
        std::string lines;
        for (bool last = false; !last;) {
            {
                std::unique_lock lock(mutex_);
                wake_.wait_for(lock, stop, std::chrono::milliseconds(10),
                               [this] { return buffer_.size() >= max_buffer_bytes_ / 2; });
                last = stop.stop_requested();  // then the workers have ended, and this swap gets the last lines
                lines.swap(buffer_);           // the workers get an empty buffer, and they do not wait for the file
            }
            space_.notify_all();
            if (!lines.empty()) {
                if (!file_.write(lines.data(), static_cast<std::streamsize>(lines.size())).flush()) {
                    const std::lock_guard lock(mutex_);
                    failed_ = true;
                    space_.notify_all();
                    return;
                }
            }
            lines.clear();
        }
    }

    std::ofstream file_;
    bool async_ = true;
    std::size_t max_buffer_bytes_ = 0;
    mutable std::mutex mutex_;  // for buffer_ and failed_ (and file_ when !async_)
    std::condition_variable_any wake_;
    std::condition_variable space_;
    std::string buffer_;
    bool failed_ = false;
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
    ~BatchDispatcher() { stop(); }

    void stop() {
        {
            const std::lock_guard lock(mutex_);
            stopped_ = true;
            waiting_.store(1, std::memory_order_relaxed);  // the workers that look at the queue come and see it
        }
        ready_.notify_all();
        threads_.clear();  // joins
        for (Request* r : queue_) r->reject();
        queue_.clear();
    }

    void push(Request& request) {
        bool wake = false;
        bool rejected = false;
        {
            const std::lock_guard lock(mutex_);
            if (stopped_ || queue_.size() >= limit_) {
                rejected = true;
            } else {
                queue_.push_back(&request);
                waiting_.store(queue_.size(), std::memory_order_relaxed);
                wake = looking_ == 0 && sleeping_ > 0;  // somebody who looks at the queue will come without a signal
            }
        }
        if (rejected) {
            request.reject();
            return;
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

[[nodiscard]] inline bool more_popular(const Popular& a, const Popular& b) { return a.second > b.second || (a.second == b.second && a.first < b.first); }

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
    [[nodiscard]] std::vector<Popular> list() const {
        std::vector<Popular> sorted = best_;
        std::ranges::sort(sorted, more_popular);
        return sorted;
    }

private:
    std::vector<Popular> best_;
};

}  // namespace w40
