#include "frames.hpp"

#include <stdexcept>
#include <utility>

namespace w39 {

Frames::Frames(std::size_t count) : memory_(static_cast<std::byte*>(os::map(count * page_bytes))), entries_(count) {
    table_.reserve(count);
    for (std::size_t f = count; f-- > 0;) empty_.push_back(static_cast<FrameId>(f));
}

Frames::~Frames() { os::unmap(memory_, count() * page_bytes); }

std::optional<FrameId> Frames::find(PageId page) const {
    const auto it = table_.find(page);
    return it == table_.end() ? std::nullopt : std::optional(it->second);
}

void Frames::pin(FrameId f) {
    Entry& e = entries_[f];
    if (e.pins++ == 0) ++pinned_;
    e.visited = true;
}

Frames::Replaced Frames::replace(PageId page) {
    Replaced r{.frame = none, .old_page = no_page, .dirty = false};
    if (!empty_.empty()) {
        r.frame = empty_.back();
        empty_.pop_back();
    } else {
        r.frame = victim();
        r.old_page = entries_[r.frame].page;
        r.dirty = entries_[r.frame].dirty;
        table_.erase(r.old_page);
        unlink(r.frame);
    }
    if (!table_.emplace(page, r.frame).second) throw std::logic_error("Frames::replace: the page is already in the pool");
    entries_[r.frame] = {.page = page, .pins = 1};
    ++pinned_;
    link_newest(r.frame);
    return r;
}

void Frames::unpin(PageId page, bool dirty) {
    const auto it = table_.find(page);
    if (it == table_.end() || entries_[it->second].pins == 0) throw std::logic_error("Frames::unpin: the page has no pin");
    Entry& e = entries_[it->second];
    e.dirty = e.dirty || dirty;
    if (--e.pins == 0) --pinned_;
}

void Frames::drop(PageId page) {
    const auto it = table_.find(page);
    if (it == table_.end()) return;
    const FrameId f = it->second;
    if (entries_[f].pins > 0) --pinned_;
    unlink(f);
    entries_[f] = {};
    empty_.push_back(f);
    table_.erase(it);
}

FrameId Frames::victim() {
    if (unpinned() == 0) throw std::logic_error("Frames::replace: all frames have pins");
    FrameId f = hand_ != none ? hand_ : oldest_;
    while (entries_[f].pins > 0 || entries_[f].visited) {
        if (entries_[f].pins == 0) entries_[f].visited = false;
        f = entries_[f].newer != none ? entries_[f].newer : oldest_;
    }
    return hand_ = f;  // unlink moves the hand to the next page
}

void Frames::link_newest(FrameId f) {
    entries_[f].older = newest_;
    (newest_ != none ? entries_[newest_].newer : oldest_) = f;
    newest_ = f;
}

void Frames::unlink(FrameId f) {
    const Entry& e = entries_[f];
    if (hand_ == f) hand_ = e.newer;  // none after the newest page: then the hand starts again at the oldest one
    (e.newer != none ? entries_[e.newer].older : newest_) = e.older;
    (e.older != none ? entries_[e.older].newer : oldest_) = e.newer;
}

}  // namespace w39
