// Week 39: io_uring, over the raw system calls. A real program uses the library
// liburing, which has the same parts and many more.
//
// The program and the kernel share two queues in memory. The program writes
// requests into the submission queue, and the kernel writes results into the
// completion queue. Each queue is the ring buffer of week 38, with one producer
// and one consumer. One of the two is the kernel.
#pragma once
#include <linux/io_uring.h>

#include <cstddef>
#include <cstdint>
#include <optional>
#include <span>

#include "file.hpp"

namespace w39 {

// One result. `id` is the number that the program gave to the request. `result`
// is the result that the system call would have: a number of bytes, possibly
// smaller than the request, or a negative error number, for example -EIO.
struct Completion {
    std::uint64_t id = 0;
    std::int64_t result = 0;
};

// The two queues for the requests of one file. The tasks 7 and 8 use this class.
// The tests have another implementation of it, which is slow, works in a random
// sequence, and fails when a test wants it.
class IoQueue {
public:
    virtual ~IoQueue() = default;

    // Puts one request into the submission queue. The kernel does not see it
    // before the next submit(). The memory of the request belongs to the kernel
    // until the program has taken the result: do not free it, do not change it,
    // and do not read it before. Returns false, and does nothing, if capacity()
    // requests are in flight.
    [[nodiscard]] virtual bool read(std::byte* to, std::size_t bytes, std::uint64_t offset, std::uint64_t id) = 0;
    [[nodiscard]] virtual bool write(const std::byte* from, std::size_t bytes, std::uint64_t offset, std::uint64_t id) = 0;

    // Gives the new requests to the kernel, and waits until take() can give at
    // least `wait_for` results. This is one system call for all requests together.
    // wait_for is not larger than in_flight().
    virtual void submit(std::size_t wait_for = 0) = 0;

    // Takes one result. Requests finish in any sequence. Returns nothing if no
    // result is there. This is not a system call.
    [[nodiscard]] virtual std::optional<Completion> take() = 0;

    [[nodiscard]] virtual std::size_t capacity() const = 0;   // the largest number of requests in flight
    [[nodiscard]] virtual std::size_t in_flight() const = 0;  // the requests whose results were not taken yet
};

// The real one.
class Ring final : public IoQueue {
public:
    // Queues for the file with this descriptor, with room for `entries` requests
    // (at most 4096), rounded up to a power of two. `flags` are IORING_SETUP_...
    // Throws std::system_error if the kernel says no.
    Ring(int file, unsigned entries, unsigned flags = 0);
    ~Ring() override;
    Ring(const Ring&) = delete;
    Ring& operator=(const Ring&) = delete;

    // True if this process can make a ring. In many containers it cannot.
    [[nodiscard]] static bool available();

    [[nodiscard]] bool read(std::byte* to, std::size_t bytes, std::uint64_t offset, std::uint64_t id) override;
    [[nodiscard]] bool write(const std::byte* from, std::size_t bytes, std::uint64_t offset, std::uint64_t id) override;
    void submit(std::size_t wait_for = 0) override;
    [[nodiscard]] std::optional<Completion> take() override;
    [[nodiscard]] std::size_t capacity() const override { return entries_; }
    [[nodiscard]] std::size_t in_flight() const override { return in_flight_; }

    // Tells the kernel about the memory of all later requests. Without it, the
    // kernel has to look up and lock the pages of the memory for each request.
    // Returns false if the kernel says no (the limit is `ulimit -l`).
    bool register_memory(std::span<std::byte> memory);

    [[nodiscard]] std::uint64_t system_calls() const { return system_calls_; }

private:
    io_uring_sqe* next_entry();
    bool push(std::uint8_t operation, std::uint8_t fixed_operation, const std::byte* memory, std::size_t bytes, std::uint64_t offset,
              std::uint64_t id);
    std::uint32_t ready() const;  // the results that wait in the completion queue

    int ring_ = -1;
    unsigned entries_ = 0, flags_ = 0;
    std::byte* queues_ = nullptr;  // the memory of the two queues
    std::size_t queues_bytes_ = 0;
    io_uring_sqe* requests_ = nullptr;  // the entries of the submission queue

    // The places of the two queues. The program writes *sq_tail_ and *cq_head_,
    // and the kernel writes *sq_head_ and *cq_tail_.
    std::uint32_t *sq_head_ = nullptr, *sq_tail_ = nullptr, *sq_flags_ = nullptr, *cq_head_ = nullptr, *cq_tail_ = nullptr;
    const io_uring_cqe* results_ = nullptr;
    std::uint32_t sq_mask_ = 0, cq_mask_ = 0;

    std::uint32_t tail_ = 0;       // our tail of the submission queue: the kernel sees it at the next submit()
    std::uint32_t given_ = 0;      // the entries that the kernel has taken
    std::uint32_t head_ = 0;       // our head of the completion queue
    std::size_t in_flight_ = 0;
    std::span<std::byte> registered_;
    std::uint64_t system_calls_ = 0;
};

}  // namespace w39
