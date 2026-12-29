// Simple versions for comparison.
#include <algorithm>
#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <memory>
#include <new>

#include "tasks.hpp"

namespace w39 {

std::uint64_t internal_waste(std::span<const SizeCount> histogram, std::span<const std::uint32_t> classes) {
    std::uint64_t waste = 0;
    std::size_t c = 0;
    for (const auto [bytes, count] : histogram) {
        while (classes[c] < bytes) ++c;
        waste += count * (classes[c] - bytes);
    }
    return waste;
}

namespace baseline {

void* LockedHeap::allocate(std::size_t bytes) {
    const std::lock_guard lock(lock_);
    void* const p = std::malloc(bytes);
    if (p == nullptr) throw std::bad_alloc();
    return p;
}

void LockedHeap::deallocate(void* p) noexcept {
    const std::lock_guard lock(lock_);
    std::free(p);
}

std::vector<std::uint32_t> best_classes(std::span<const SizeCount> histogram, std::size_t k) {
    const std::size_t n = histogram.size();
    if (n == 0) return {};
    k = std::min(k, n);
    // sum[j]: the number of requests of the first j sizes. Blocks for the sizes
    // i + 1 ... j in one class need size(j) * (sum[j] - sum[i]) bytes. The waste is
    // these bytes minus a constant, so the smallest number of bytes is best.
    std::vector<std::uint64_t> sum(n + 1);
    for (std::size_t j = 1; j <= n; ++j) sum[j] = sum[j - 1] + histogram[j - 1].count;
    constexpr std::uint64_t never = std::numeric_limits<std::uint64_t>::max() / 2;

    // best[j]: the bytes for the first j sizes with at most m classes, and
    // last[m][j]: the number of sizes before the last of these classes.
    std::vector<std::uint64_t> best(n + 1, never), next(n + 1, never);
    std::vector<std::vector<std::uint32_t>> last(k, std::vector<std::uint32_t>(n + 1));
    best[0] = next[0] = 0;
    for (std::size_t m = 0; m < k; ++m) {
        for (std::size_t j = 1; j <= n; ++j) {
            std::uint64_t smallest = never;
            for (std::size_t i = 0; i < j; ++i) {
                const std::uint64_t bytes = best[i] + histogram[j - 1].bytes * (sum[j] - sum[i]);
                if (bytes < smallest) {
                    smallest = bytes;
                    last[m][j] = static_cast<std::uint32_t>(i);
                }
            }
            next[j] = smallest;
        }
        std::swap(best, next);
    }

    std::vector<std::uint32_t> classes;
    for (std::size_t m = k, j = n; j > 0; j = last[m][j]) {
        classes.push_back(histogram[j - 1].bytes);
        --m;
    }
    std::ranges::reverse(classes);
    return classes;
}

namespace {
struct AlignedDeleter {
    std::align_val_t align;
    void operator()(std::byte* p) const noexcept { ::operator delete(p, align); }
};

// Reads or writes one whole page, retrying on -EINTR and short transfers.
// A page after the end of the file (n == 0) is an error.
void transfer(File& file, bool write, std::byte* bytes, PageId page) {
    const std::uint64_t base = std::uint64_t{page} * page_bytes;
    for (std::size_t done = 0; done < page_bytes;) {
        const std::int64_t n =
            write ? file.pwrite(bytes + done, page_bytes - done, base + done) : file.pread(bytes + done, page_bytes - done, base + done);
        if (n == -EINTR) continue;
        if (n <= 0) throw_error(n < 0 ? n : -EIO, "baseline: a page");
        done += static_cast<std::size_t>(n);
    }
}
}  // namespace

std::size_t read_direct(File& file, std::uint64_t offset, std::span<std::byte> out) {
    const DirectRules rules = file.rules();
    const std::size_t block = std::max<std::size_t>(rules.block, 1);
    const std::size_t align = std::max<std::size_t>(rules.memory, page_bytes);
    const std::size_t buf_size = std::max(page_bytes, block);
    const std::unique_ptr<std::byte, AlignedDeleter> buffer(
        static_cast<std::byte*>(::operator new(buf_size, std::align_val_t{align})), AlignedDeleter{std::align_val_t{align}});
    std::size_t done = 0;
    while (done < out.size()) {
        const std::uint64_t at = offset + done;
        const std::size_t skip = static_cast<std::size_t>(at % block);  // the bytes of the block before the range
        const std::size_t bytes = buf_size - static_cast<std::size_t>((at - skip) % buf_size);  // to the end of the buffer-aligned block
        const std::int64_t n = file.pread(buffer.get(), bytes, at - skip);
        if (n == -EINTR) continue;
        if (n < 0) throw_error(n, "read_direct");
        if (static_cast<std::size_t>(n) <= skip) break;  // the end of the file
        const std::size_t use = std::min(static_cast<std::size_t>(n) - skip, out.size() - done);
        std::memcpy(out.data() + done, buffer.get() + skip, use);
        done += use;
    }
    return done;
}

std::uint64_t SyncLog::append(std::string_view payload) {
    std::string record;
    append_record(record, payload);
    const std::lock_guard lock(lock_);
    for (std::size_t done = 0; done < record.size();) {
        const std::int64_t n = file_.pwrite(reinterpret_cast<const std::byte*>(record.data()) + done, record.size() - done, end_ + done);
        if (n == -EINTR) continue;
        if (n <= 0) throw_error(n < 0 ? n : -EIO, "SyncLog: pwrite");
        done += static_cast<std::size_t>(n);
    }
    std::int64_t r = 0;
    do r = file_.fdatasync();
    while (r == -EINTR);
    if (r < 0) throw_error(r, "SyncLog: fdatasync");
    end_ += record.size();
    return end_;
}

void read_pages(File& file, std::span<const PageId> pages, std::span<std::byte> out) {
    for (std::size_t i = 0; i < pages.size(); ++i) transfer(file, false, out.data() + i * page_bytes, pages[i]);
}

bool SyncPool::fix_many(std::span<const PageId> pages, std::span<std::byte*> data) {
    if (pages.size() > frames_.unpinned()) return false;  // simple, and sometimes too careful
    for (std::size_t i = 0; i < pages.size(); ++i) {
        if (const auto f = frames_.find(pages[i])) {
            frames_.pin(*f);
            data[i] = frames_.bytes(*f);
            continue;
        }
        const Frames::Replaced r = frames_.replace(pages[i]);
        data[i] = frames_.bytes(r.frame);
        if (r.dirty) transfer(file_, true, data[i], r.old_page);
        transfer(file_, false, data[i], pages[i]);
    }
    return true;
}

void SyncPool::checkpoint() {
    for (FrameId f = 0; f < frames_.count(); ++f) {
        if (!frames_.is_dirty(f)) continue;
        transfer(file_, true, frames_.bytes(f), frames_.page_of(f));
        frames_.mark_clean(f);
    }
}

}  // namespace baseline

}  // namespace w39
