// Task 7: many pages through the queue of io_uring. Now there is one request in
// flight, and we wait for it before we start the next one: it is correct, and as
// slow as pread.
#include <cerrno>

#include "tasks.hpp"

namespace w39 {

void read_pages(IoQueue& queue, std::span<const PageId> pages, std::span<std::byte> out) {
    for (std::size_t i = 0; i < pages.size(); ++i) {
        std::size_t got = 0;  // the bytes of this page that are here
        while (got < page_bytes) {
            if (!queue.read(out.data() + i * page_bytes + got, page_bytes - got, std::uint64_t{pages[i]} * page_bytes + got, i))
                throw_error(-EBUSY, "read_pages");
            queue.submit(1);
            const Completion c = queue.take().value();
            if (c.result == -EINTR || c.result == -EAGAIN) continue;
            if (c.result <= 0) throw_error(c.result < 0 ? c.result : -EIO, "read_pages");
            got += static_cast<std::size_t>(c.result);
        }
    }
}

}  // namespace w39
