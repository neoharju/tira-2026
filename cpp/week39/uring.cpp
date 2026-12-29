#include "uring.hpp"

#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/uio.h>
#include <unistd.h>

#include <algorithm>
#include <atomic>
#include <cerrno>
#include <cstdint>
#include <cstring>
#include <limits>
#include <system_error>
#include <thread>

namespace w39 {

namespace {

// The numbers in the shared memory are read and written by the kernel at the
// same time, so each access is atomic (week 38).
std::uint32_t load(const std::uint32_t* p, std::memory_order order) {
    return std::atomic_ref(*const_cast<std::uint32_t*>(p)).load(order);
}
void store(std::uint32_t* p, std::uint32_t value, std::memory_order order) { std::atomic_ref(*p).store(value, order); }

template <class T>
T* at(std::byte* base, std::size_t offset) {
    return reinterpret_cast<T*>(base + offset);
}

}  // namespace

bool Ring::available() {
    io_uring_params p{};
    const long fd = ::syscall(SYS_io_uring_setup, 1, &p);
    if (fd < 0) return false;
    ::close(static_cast<int>(fd));
    return (p.features & IORING_FEAT_SINGLE_MMAP) != 0;  // Linux 5.4 and later
}

Ring::Ring(int file, unsigned entries, unsigned flags) : flags_(flags) {
    struct SetupGuard {
        int fd = -1;
        void* queues = MAP_FAILED;
        std::size_t queues_bytes = 0;
        void* requests = MAP_FAILED;
        std::size_t requests_bytes = 0;
        void release() noexcept {
            fd = -1;
            queues = MAP_FAILED;
            requests = MAP_FAILED;
        }
        ~SetupGuard() {
            if (requests != MAP_FAILED) ::munmap(requests, requests_bytes);
            if (queues != MAP_FAILED) ::munmap(queues, queues_bytes);
            if (fd >= 0) ::close(fd);
        }
    } guard;

    // 1. The kernel makes the queues and says where their parts are.
    io_uring_params p{};
    p.flags = flags;
    p.sq_thread_idle = 100;  // for IORING_SETUP_SQPOLL: its thread sleeps after 100 ms without a request
    guard.fd = static_cast<int>(::syscall(SYS_io_uring_setup, entries, &p));
    if (guard.fd < 0) throw std::system_error(errno, std::generic_category(), "io_uring_setup");
    if ((p.features & IORING_FEAT_SINGLE_MMAP) == 0)
        throw std::system_error(ENOTSUP, std::generic_category(), "io_uring: single mmap required");
    entries_ = p.sq_entries;

    // 2. The program maps them: one area with the two queues, one with the requests.
    // Check each syscall immediately so its errno is preserved and RAII cleans up prior resources.
    guard.queues_bytes =
        std::max<std::size_t>(p.sq_off.array + p.sq_entries * sizeof(std::uint32_t), p.cq_off.cqes + p.cq_entries * sizeof(io_uring_cqe));
    guard.queues = ::mmap(nullptr, guard.queues_bytes, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_POPULATE, guard.fd, IORING_OFF_SQ_RING);
    if (guard.queues == MAP_FAILED) throw std::system_error(errno, std::generic_category(), "io_uring: mmap queues");

    guard.requests_bytes = entries_ * sizeof(io_uring_sqe);
    guard.requests = ::mmap(nullptr, guard.requests_bytes, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_POPULATE, guard.fd, IORING_OFF_SQES);
    if (guard.requests == MAP_FAILED) throw std::system_error(errno, std::generic_category(), "io_uring: mmap sqes");

    // The kernel keeps a table with the file: requests then name it by its number, 0.
    if (::syscall(SYS_io_uring_register, guard.fd, IORING_REGISTER_FILES, &file, 1) < 0)
        throw std::system_error(errno, std::generic_category(), "io_uring: register files");

    ring_ = guard.fd;
    queues_bytes_ = guard.queues_bytes;
    queues_ = static_cast<std::byte*>(guard.queues);
    requests_ = static_cast<io_uring_sqe*>(guard.requests);
    guard.release();

    sq_head_ = at<std::uint32_t>(queues_, p.sq_off.head);
    sq_tail_ = at<std::uint32_t>(queues_, p.sq_off.tail);
    sq_flags_ = at<std::uint32_t>(queues_, p.sq_off.flags);
    sq_mask_ = *at<std::uint32_t>(queues_, p.sq_off.ring_mask);
    cq_head_ = at<std::uint32_t>(queues_, p.cq_off.head);
    cq_tail_ = at<std::uint32_t>(queues_, p.cq_off.tail);
    cq_mask_ = *at<std::uint32_t>(queues_, p.cq_off.ring_mask);
    results_ = at<io_uring_cqe>(queues_, p.cq_off.cqes);

    // Place i of the queue names request i. We never use another sequence.
    std::uint32_t* const array = at<std::uint32_t>(queues_, p.sq_off.array);
    for (std::uint32_t i = 0; i < p.sq_entries; ++i) array[i] = i;
}

Ring::~Ring() {
    ::munmap(requests_, entries_ * sizeof(io_uring_sqe));
    ::munmap(queues_, queues_bytes_);
    ::close(ring_);
}

io_uring_sqe* Ring::next_entry() {
    if (in_flight_ == entries_) return nullptr;
    // There is a free entry. But with SQPOLL, the result of a request can come before
    // the kernel moves the head over its entry. Then wait: it takes only a moment.
    while (tail_ - load(sq_head_, std::memory_order_acquire) == entries_) std::this_thread::yield();
    io_uring_sqe* const e = &requests_[tail_ & sq_mask_];
    std::memset(e, 0, sizeof *e);
    return e;
}

bool Ring::push(std::uint8_t operation, std::uint8_t fixed_operation, const std::byte* memory, std::size_t bytes, std::uint64_t offset,
                std::uint64_t id) {
    if (bytes > std::numeric_limits<std::uint32_t>::max())
        throw std::system_error(EINVAL, std::generic_category(), "io_uring: transfer exceeds 4 GiB");
    io_uring_sqe* const e = next_entry();
    if (e == nullptr) return false;
    const auto addr = reinterpret_cast<std::uintptr_t>(memory);
    const auto base = reinterpret_cast<std::uintptr_t>(registered_.data());
    const bool fixed = !registered_.empty() && addr >= base && addr - base <= registered_.size() && bytes <= registered_.size() - (addr - base);
    e->opcode = fixed ? fixed_operation : operation;
    e->flags = IOSQE_FIXED_FILE;
    e->fd = 0;
    e->addr = addr;
    e->len = static_cast<std::uint32_t>(bytes);
    e->off = offset;
    e->user_data = id;
    ++tail_;
    ++in_flight_;
    return true;
}

bool Ring::read(std::byte* to, std::size_t bytes, std::uint64_t offset, std::uint64_t id) {
    return push(IORING_OP_READ, IORING_OP_READ_FIXED, to, bytes, offset, id);
}

bool Ring::write(const std::byte* from, std::size_t bytes, std::uint64_t offset, std::uint64_t id) {
    return push(IORING_OP_WRITE, IORING_OP_WRITE_FIXED, from, bytes, offset, id);
}

std::uint32_t Ring::ready() const { return load(cq_tail_, std::memory_order_acquire) - head_; }

void Ring::submit(std::size_t wait_for) {
    // The requests are complete before the kernel can see the new tail: release.
    store(sq_tail_, tail_, std::memory_order_release);

    while (true) {
        unsigned flags = 0;
        if ((flags_ & IORING_SETUP_SQPOLL) != 0) {
            // A thread of the kernel looks at the tail all the time, and takes the
            // requests without a system call. Only if it sleeps, we must wake it. The
            // store above must come before this load. That is the sequence that an
            // x86 core can change (week 38), so here is a full fence.
            given_ = tail_;
            std::atomic_thread_fence(std::memory_order_seq_cst);
            if ((load(sq_flags_, std::memory_order_relaxed) & IORING_SQ_NEED_WAKEUP) != 0) flags = IORING_ENTER_SQ_WAKEUP;
        }
        if (given_ == tail_ && flags == 0 && ready() >= wait_for) return;
        if (wait_for > 0) flags |= IORING_ENTER_GETEVENTS;
        ++system_calls_;
        const long taken = ::syscall(SYS_io_uring_enter, ring_, tail_ - given_, static_cast<unsigned>(wait_for), flags, nullptr, 0);
        if (taken >= 0) {
            given_ += static_cast<std::uint32_t>(taken);
        } else if (errno != EINTR && errno != EAGAIN) {  // EAGAIN: the kernel has no memory at the moment
            throw std::system_error(errno, std::generic_category(), "io_uring_enter");
        }
    }
}

std::optional<Completion> Ring::take() {
    if (ready() == 0) return std::nullopt;  // the acquire in ready() makes the result visible
    const io_uring_cqe& e = results_[head_ & cq_mask_];
    const Completion c{.id = e.user_data, .result = e.res};
    ++head_;
    store(cq_head_, head_, std::memory_order_release);  // now the kernel can use this place again
    --in_flight_;
    return c;
}

bool Ring::register_memory(std::span<std::byte> memory) {
    iovec area{.iov_base = memory.data(), .iov_len = memory.size()};
    if (::syscall(SYS_io_uring_register, ring_, IORING_REGISTER_BUFFERS, &area, 1) < 0) return false;
    registered_ = memory;
    return true;
}

}  // namespace w39
