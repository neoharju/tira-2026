#pragma once
// Shared test-only utilities for C++ weeks (kept separate from tira.hpp so
// student headers and benchmarks do not pull in doctest or POSIX mmap).

#include <doctest/doctest.h>
#include <omp.h>
#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <cstddef>
#include <iterator>
#include <memory>
#include <new>

namespace tira::test {

// Runs f once for each OpenMP thread count, then restores the previous limit.
template <class F>
void with_thread_counts(F f) {
    struct Restore {
        int saved;
        ~Restore() { omp_set_num_threads(saved); }
    } restore{omp_get_max_threads()};
    for (int t : {1, 2, 3, 4, 7}) {
        omp_set_num_threads(t);
        CAPTURE(t);
        f();
    }
}

enum class Side { end, begin };

// Array of n elements placed directly adjacent to an inaccessible guard page
// (immediately before the first element for Side::begin, or immediately after
// the last element for Side::end). Out-of-bounds loads/stores fault in every
// preset, including masked SIMD accesses that ASan does not instrument.
template <class T>
class Guarded {
public:
    explicit Guarded(std::size_t n, T value = T{}) : Guarded(n, Side::end, value) {}

    Guarded(std::size_t n, Side side, T value = T{}) : n_(n) {
        const auto page = static_cast<std::size_t>(sysconf(_SC_PAGESIZE));
        const std::size_t data_bytes = (n * sizeof(T) + page - 1) / page * page;
        bytes_ = data_bytes + 2 * page;
        void* p = mmap(nullptr, bytes_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (p == MAP_FAILED) throw std::bad_alloc();
        base_ = static_cast<std::byte*>(p);
        if (mprotect(base_, page, PROT_NONE) != 0 || mprotect(base_ + page + data_bytes, page, PROT_NONE) != 0) {
            munmap(base_, bytes_);
            throw std::bad_alloc();
        }
        const std::size_t byte_offset = side == Side::begin ? page : page + data_bytes - n * sizeof(T);
        data_ = reinterpret_cast<T*>(base_ + byte_offset);
        std::uninitialized_fill_n(data_, n, value);
    }

    template <class Range>
    static Guarded copy(const Range& values, Side side = Side::end) {
        Guarded out(std::size(values), side);
        std::copy(std::begin(values), std::end(values), out.data_);
        return out;
    }

    ~Guarded() {
        if (base_) {
            std::destroy_n(data_, n_);
            munmap(base_, bytes_);
        }
    }
    Guarded(const Guarded&) = delete;
    Guarded& operator=(const Guarded&) = delete;
    Guarded(Guarded&& other) noexcept : n_(other.n_), bytes_(other.bytes_), base_(other.base_), data_(other.data_) {
        other.n_ = 0;
        other.bytes_ = 0;
        other.base_ = nullptr;
        other.data_ = nullptr;
    }
    Guarded& operator=(Guarded&&) = delete;

    std::size_t size() const { return n_; }
    T* data() { return data_; }
    const T* data() const { return data_; }
    T* begin() { return data_; }
    T* end() { return data_ + n_; }
    const T* begin() const { return data_; }
    const T* end() const { return data_ + n_; }
    T& operator[](std::size_t i) { return data_[i]; }
    const T& operator[](std::size_t i) const { return data_[i]; }

private:
    std::size_t n_ = 0, bytes_ = 0;
    std::byte* base_ = nullptr;
    T* data_ = nullptr;
};

}  // namespace tira::test
