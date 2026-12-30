#pragma once
// Shared test-only utilities for C++ weeks (kept separate from tira.hpp so
// student headers and benchmarks do not pull in doctest or POSIX mmap).

#include <doctest/doctest.h>
#include <omp.h>
#include <sys/mman.h>
#include <unistd.h>

#include <algorithm>
#include <cerrno>
#include <cstddef>
#include <cstdlib>
#include <filesystem>
#include <iterator>
#include <limits>
#include <memory>
#include <new>
#include <string>
#include <string_view>
#include <system_error>
#include <utility>

#if defined(__has_feature)
#define TIRA_TEST_HAS_ASAN __has_feature(address_sanitizer)
#else
#define TIRA_TEST_HAS_ASAN 0
#endif
#if (defined(__SANITIZE_ADDRESS__) || TIRA_TEST_HAS_ASAN) && __has_include(<sanitizer/asan_interface.h>)
#include <sanitizer/asan_interface.h>
#else
#ifndef ASAN_POISON_MEMORY_REGION
#define ASAN_POISON_MEMORY_REGION(address, size) (static_cast<void>(address), static_cast<void>(size))
#define ASAN_UNPOISON_MEMORY_REGION(address, size) (static_cast<void>(address), static_cast<void>(size))
#endif
#endif

namespace tira::test {

// Temporarily sets OpenMP's thread count and restores the previous limit on scope exit.
class ScopedOmpThreads {
public:
    explicit ScopedOmpThreads(int threads) noexcept : saved_(omp_get_max_threads()) { omp_set_num_threads(threads); }
    ~ScopedOmpThreads() { omp_set_num_threads(saved_); }
    ScopedOmpThreads(const ScopedOmpThreads&) = delete;
    ScopedOmpThreads& operator=(const ScopedOmpThreads&) = delete;
    ScopedOmpThreads(ScopedOmpThreads&&) = delete;
    ScopedOmpThreads& operator=(ScopedOmpThreads&&) = delete;

private:
    int saved_;
};

// Private temporary directory (mode 0700 via mkdtemp), removed recursively on scope exit.
class TempDir {
public:
    explicit TempDir(std::string_view prefix = "tira-test-") {
        const char* tmp = std::getenv("TMPDIR");
        const std::filesystem::path base =
            (tmp != nullptr && *tmp != '\0') ? std::filesystem::path(tmp) : std::filesystem::temp_directory_path();
        std::string tmpl = (base / (std::string(prefix) + "XXXXXX")).string();
        if (::mkdtemp(tmpl.data()) == nullptr) {
            throw std::system_error(errno, std::generic_category(), "mkdtemp");
        }
        path_ = std::move(tmpl);
    }

    ~TempDir() { cleanup(); }
    TempDir(const TempDir&) = delete;
    TempDir& operator=(const TempDir&) = delete;
    TempDir(TempDir&& other) noexcept : path_(std::move(other.path_)) { other.path_.clear(); }
    TempDir& operator=(TempDir&& other) noexcept {
        if (this != &other) {
            cleanup();
            path_ = std::move(other.path_);
            other.path_.clear();
        }
        return *this;
    }

    [[nodiscard]] const std::filesystem::path& path() const noexcept { return path_; }
    [[nodiscard]] std::filesystem::path file(std::string_view name) const { return path_ / name; }

private:
    void cleanup() noexcept {
        if (!path_.empty()) {
            std::error_code ec;
            std::filesystem::remove_all(path_, ec);
            path_.clear();
        }
    }

    std::filesystem::path path_;
};

// Runs f once for each OpenMP thread count, then restores the previous limit.
template <class F>
void with_thread_counts(F&& f) {
    const ScopedOmpThreads restore{omp_get_max_threads()};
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
    explicit Guarded(std::size_t n, T value = T{}) : Guarded(n, Side::end, std::move(value)) {}

    Guarded(std::size_t n, Side side, T value = T{}) : Guarded(UninitializedTag{}, n, side) {
        try {
            std::uninitialized_fill_n(data_, n_, value);
        } catch (...) {
            release();
            throw;
        }
    }

    template <class Range>
    [[nodiscard]] static Guarded copy(const Range& values, Side side = Side::end) {
        Guarded out(UninitializedTag{}, std::size(values), side);
        try {
            std::uninitialized_copy(std::begin(values), std::end(values), out.data_);
        } catch (...) {
            out.release();
            throw;
        }
        return out;
    }

    ~Guarded() {
        if (base_ != nullptr) {
            std::destroy_n(data_, n_);
            release();
        }
    }
    Guarded(const Guarded&) = delete;
    Guarded& operator=(const Guarded&) = delete;
    Guarded(Guarded&& other) noexcept
        : n_(other.n_),
          bytes_(other.bytes_),
          base_(other.base_),
          data_(other.data_),
          slop_ptr_(other.slop_ptr_),
          slop_bytes_(other.slop_bytes_) {
        other.n_ = 0;
        other.bytes_ = 0;
        other.base_ = nullptr;
        other.data_ = nullptr;
        other.slop_ptr_ = nullptr;
        other.slop_bytes_ = 0;
    }
    Guarded& operator=(Guarded&&) = delete;

    [[nodiscard]] std::size_t size() const noexcept { return n_; }
    [[nodiscard]] T* data() noexcept { return data_; }
    [[nodiscard]] const T* data() const noexcept { return data_; }
    [[nodiscard]] T* begin() noexcept { return data_; }
    [[nodiscard]] T* end() noexcept { return data_ + n_; }
    [[nodiscard]] const T* begin() const noexcept { return data_; }
    [[nodiscard]] const T* end() const noexcept { return data_ + n_; }
    [[nodiscard]] T& operator[](std::size_t i) noexcept { return data_[i]; }
    [[nodiscard]] const T& operator[](std::size_t i) const noexcept { return data_[i]; }

private:
    struct UninitializedTag {};

    Guarded(UninitializedTag, std::size_t n, Side side) : n_(n) {
        const long ps = ::sysconf(_SC_PAGESIZE);
        if (ps <= 0) throw std::bad_alloc();
        const auto page = static_cast<std::size_t>(ps);
        if (alignof(T) > page) throw std::bad_alloc();

        constexpr std::size_t kMaxSize = std::numeric_limits<std::size_t>::max();
        if (n > kMaxSize / sizeof(T)) throw std::bad_alloc();
        const std::size_t elem_bytes = n * sizeof(T);
        if (elem_bytes > kMaxSize - (page - 1)) throw std::bad_alloc();
        const std::size_t data_bytes = ((elem_bytes + page - 1) / page) * page;
        if (data_bytes > kMaxSize - 2 * page) throw std::bad_alloc();
        bytes_ = data_bytes + 2 * page;

        void* p = ::mmap(nullptr, bytes_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (p == MAP_FAILED) throw std::bad_alloc();
        base_ = static_cast<std::byte*>(p);
        if (::mprotect(base_, page, PROT_NONE) != 0 || ::mprotect(base_ + page + data_bytes, page, PROT_NONE) != 0) {
            ::munmap(base_, bytes_);
            base_ = nullptr;
            bytes_ = 0;
            throw std::bad_alloc();
        }
        const std::size_t byte_offset = side == Side::begin ? page : page + data_bytes - elem_bytes;
        data_ = reinterpret_cast<T*>(base_ + byte_offset);

        // Poison the unused slop bytes inside the data pages under ASan so out-of-bounds
        // accesses on the non-guard-page side are also caught in debug builds.
        slop_bytes_ = data_bytes - elem_bytes;
        if (slop_bytes_ > 0) {
            slop_ptr_ = side == Side::begin ? base_ + page + elem_bytes : base_ + page;
            ASAN_POISON_MEMORY_REGION(slop_ptr_, slop_bytes_);
        }
    }

    void release() noexcept {
        if (base_ != nullptr) {
            if (slop_bytes_ > 0) {
                ASAN_UNPOISON_MEMORY_REGION(slop_ptr_, slop_bytes_);
            }
            ::munmap(base_, bytes_);
            n_ = 0;
            bytes_ = 0;
            base_ = nullptr;
            data_ = nullptr;
            slop_ptr_ = nullptr;
            slop_bytes_ = 0;
        }
    }

    std::size_t n_ = 0;
    std::size_t bytes_ = 0;
    std::byte* base_ = nullptr;
    T* data_ = nullptr;
    std::byte* slop_ptr_ = nullptr;
    std::size_t slop_bytes_ = 0;
};

}  // namespace tira::test
