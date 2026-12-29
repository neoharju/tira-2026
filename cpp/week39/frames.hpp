// Week 39: the frames of a buffer pool (week 27), without the input and output.
// This class knows which page is in which frame, it counts the pins, and it
// chooses the victims. The pools of task 8 read and write the pages.
#pragma once
#include <cstddef>
#include <cstdint>
#include <limits>
#include <optional>
#include <span>
#include <unordered_map>
#include <vector>

#include "os.hpp"

namespace w39 {

using PageId = std::uint32_t;
using FrameId = std::uint32_t;
inline constexpr PageId no_page = std::numeric_limits<PageId>::max();
using os::page_bytes;

class Frames {
public:
    // `count` frames of 4096 bytes, at addresses that are multiples of 4096.
    explicit Frames(std::size_t count);
    ~Frames();
    Frames(const Frames&) = delete;
    Frames& operator=(const Frames&) = delete;

    [[nodiscard]] std::size_t count() const { return entries_.size(); }
    [[nodiscard]] std::byte* bytes(FrameId f) { return memory_.data + f * page_bytes; }
    [[nodiscard]] std::span<std::byte> memory() { return {memory_.data, memory_.bytes}; }

    // The frame of a page, if the page is in the pool.
    [[nodiscard]] std::optional<FrameId> find(PageId page) const;

    // The number of frames without a pin: so many new pages have room.
    [[nodiscard]] std::size_t unpinned() const { return count() - pinned_; }

    // One more pin for a page that is in the pool.
    void pin(FrameId f);

    // Takes a frame without a pin (there must be one) and gives it to `page`,
    // which is not in the pool. The page gets one pin, and it is not dirty. The
    // bytes in the frame are still the ones of the old page. If it was dirty, they
    // must go to the disk before they are lost.
    struct Replaced {
        FrameId frame;
        PageId old_page;  // no_page: the frame was empty
        bool dirty;       // of the old page
    };
    [[nodiscard]] Replaced replace(PageId page);

    // Takes one pin away. `dirty`: the page was changed. Throws std::logic_error
    // if the page is not in the pool, or has no pin.
    void unpin(PageId page, bool dirty);

    // Takes a page out of the pool, with all its pins: its read has failed.
    void drop(PageId page);

    [[nodiscard]] PageId page_of(FrameId f) const { return entries_[f].page; }
    [[nodiscard]] bool is_dirty(FrameId f) const { return entries_[f].dirty; }
    void mark_clean(FrameId f) { entries_[f].dirty = false; }
    [[nodiscard]] std::uint32_t pins(FrameId f) const { return entries_[f].pins; }

private:
    struct MappedMemory {
        std::byte* data = nullptr;
        std::size_t bytes = 0;
        explicit MappedMemory(std::size_t n) : data(n > 0 ? static_cast<std::byte*>(os::map(n)) : nullptr), bytes(n) {}
        ~MappedMemory() {
            if (data != nullptr) os::unmap(data, bytes);
        }
        MappedMemory(const MappedMemory&) = delete;
        MappedMemory& operator=(const MappedMemory&) = delete;
    };

    static constexpr FrameId none = std::numeric_limits<FrameId>::max();
    struct Entry {
        PageId page = no_page;
        std::uint32_t pins = 0;
        FrameId newer = none, older = none;  // the pages in the sequence in which they came
        bool dirty = false, visited = false;
    };
    FrameId victim();
    void link_newest(FrameId f);
    void unlink(FrameId f);

    MappedMemory memory_;
    std::vector<Entry> entries_;
    std::unordered_map<PageId, FrameId> table_;
    std::vector<FrameId> empty_;
    std::size_t pinned_ = 0;  // the frames with at least one pin
    // The replacement is SIEVE (Zhang et al., NSDI 2024). A hand goes from the
    // oldest page to the newest one. A page that was used since the last visit
    // stays, and the first page that was not used is the victim.
    FrameId newest_ = none, oldest_ = none, hand_ = none;
};

}  // namespace w39
