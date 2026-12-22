// Week 38: the environment of a lock-free structure.
//
// Every structure of this week is a template over an environment `Env`. The
// environment gives it atomics, plain shared variables, and memory:
//
//   Real   the machine that you sit at: std::atomic, new and delete
//   Model  the model checker of model.hpp, which shows every order
//
// So the code that the benchmark measures is the code that the checker checks.
#pragma once
#include <immintrin.h>

#include <atomic>
#include <cstddef>
#include <utility>

namespace w38 {

struct Real {
    template <class T>
    using atomic = std::atomic<T>;

    // A plain variable that threads share. Its users must have an order between
    // them: a write and another access at the same time are a data race. The
    // model checker and ThreadSanitizer look for that.
    template <class T>
    class var {
    public:
        var() = default;
        explicit var(T value) : value_(std::move(value)) {}
        T read() const { return value_; }
        void write(T value) { value_ = std::move(value); }

    private:
        T value_{};
    };

    // In a loop that waits for another thread: tells the CPU that we only wait.
    static void pause() { _mm_pause(); }
    static void fence(std::memory_order order) { std::atomic_thread_fence(order); }

    // Memory that one thread can free while others still look at it.
    template <class T, class... Args>
    static T* make(Args&&... args) {
        return new T(std::forward<Args>(args)...);
    }
    template <class T>
    static void destroy(T* p) {
        delete p;
    }

    // A name for the traces of the model checker. Here it does nothing.
    template <class X>
    static void name(X&, const char*, std::size_t = 0) {}
};

// The size of a cache line on x86-64. std::hardware_destructive_interference_size
// says the same, but GCC warns that it can change with the compiler options.
inline constexpr std::size_t cache_line = 64;

}  // namespace w38
